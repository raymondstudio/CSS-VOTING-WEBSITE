begin;

do $migration_preflight$
begin
  if to_regclass('public.authorized_students') is null
    or to_regclass('public.elections') is null
    or to_regclass('public.positions') is null
    or to_regclass('public.candidates') is null
    or to_regclass('public.voter_participation') is null
    or to_regclass('public.anonymous_ballots') is null
    or to_regclass('public.draft_ballots') is null
    or to_regclass('public.election_eligibility') is null
    or to_regclass('public.audit_logs') is null
    or to_regprocedure('public.is_admin()') is null
  then
    raise exception 'Election and student administration foundations are missing; apply migrations 301-305 first';
  end if;
end;
$migration_preflight$;

alter table public.elections
  add column if not exists is_visible boolean not null default true;

create or replace function public.prevent_hidden_election_from_opening()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if new.status = 'open' and not new.is_visible then
    raise exception 'An election must be visible before voting can open';
  end if;
  return new;
end;
$$;

drop trigger if exists hidden_election_cannot_open on public.elections;
create trigger hidden_election_cannot_open
before insert or update of status, is_visible on public.elections
for each row execute function public.prevent_hidden_election_from_opening();

create or replace function public.set_election_visibility(
  p_election_id uuid,
  p_visible boolean
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_election public.elections;
  v_next_status public.election_status;
begin
  if not public.is_admin() then
    raise exception 'Only administrators may change election visibility';
  end if;
  if p_visible is null then
    raise exception 'Election visibility must be specified';
  end if;

  select * into v_election
  from public.elections
  where id = p_election_id
  for update;
  if v_election.id is null then
    raise exception 'Election not found';
  end if;

  v_next_status := v_election.status;
  if not p_visible and v_next_status in ('open', 'paused') then
    v_next_status := 'closed';
  end if;

  update public.elections
  set is_visible = p_visible,
      status = v_next_status,
      resume_at = case when v_next_status = 'paused' then resume_at else null end,
      results_visible = case when p_visible then results_visible else false end,
      updated_at = now()
  where id = p_election_id;

  if v_next_status is distinct from v_election.status then
    insert into public.election_state_history (
      election_id, previous_status, next_status, admin_id, context
    )
    values (
      p_election_id,
      v_election.status,
      v_next_status,
      auth.uid(),
      jsonb_build_object('reason', 'election_hidden')
    );
  end if;

  insert into public.audit_logs (admin_id, action, context)
  values (
    auth.uid(),
    'election.visibility_changed',
    jsonb_build_object(
      'election_id', p_election_id,
      'visible', p_visible,
      'previous_status', v_election.status,
      'status', v_next_status
    )
  );
end;
$$;

create or replace function public.delete_election(p_election_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_election public.elections;
begin
  if not public.is_admin() then
    raise exception 'Only administrators may delete elections';
  end if;

  select * into v_election
  from public.elections
  where id = p_election_id
  for update;
  if v_election.id is null then
    raise exception 'Election not found';
  end if;
  if v_election.status <> 'upcoming' then
    raise exception 'Only upcoming elections can be deleted; hide the election instead';
  end if;
  if exists (select 1 from public.voter_participation where election_id = p_election_id)
    or exists (select 1 from public.anonymous_ballots where election_id = p_election_id)
    or exists (select 1 from public.draft_ballots where election_id = p_election_id)
  then
    raise exception 'An election with ballot activity cannot be deleted; hide it instead';
  end if;

  delete from public.election_eligibility where election_id = p_election_id;
  delete from public.candidates where election_id = p_election_id;
  delete from public.positions where election_id = p_election_id;
  delete from public.elections where id = p_election_id;

  insert into public.audit_logs (admin_id, action, context)
  values (
    auth.uid(),
    'election.deleted',
    jsonb_build_object('election_id', p_election_id, 'title', v_election.title)
  );
end;
$$;

create or replace function public.prepare_authorized_student_deletion(p_student_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_auth_user_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Only administrators may delete student records';
  end if;

  select auth_user_id into v_auth_user_id
  from public.authorized_students
  where id = p_student_id
  for update;
  if not found then
    raise exception 'Authorized student not found';
  end if;
  if v_auth_user_id is not null and exists (
    select 1 from public.admin_roles where user_id = v_auth_user_id
  ) then
    raise exception 'Administrator accounts cannot be deleted from student management';
  end if;
  if exists (
    select 1 from public.voter_participation
    where student_id = p_student_id
  ) then
    raise exception 'A student with submitted votes cannot be deleted; disable the account instead';
  end if;

  update public.authorized_students
  set eligible = false,
      account_status = 'disabled',
      updated_at = now()
  where id = p_student_id;

  update public.election_eligibility
  set eligible = false,
      configured_at = now(),
      configured_by = auth.uid()
  where student_id = p_student_id;

  return v_auth_user_id;
end;
$$;

create or replace function public.delete_authorized_student(p_student_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_auth_user_id uuid;
  v_matriculation_number text;
begin
  if not public.is_admin() then
    raise exception 'Only administrators may delete student records';
  end if;

  select auth_user_id, matriculation_number
  into v_auth_user_id, v_matriculation_number
  from public.authorized_students
  where id = p_student_id
  for update;
  if not found then
    raise exception 'Authorized student not found';
  end if;
  if v_auth_user_id is not null and exists (
    select 1 from public.admin_roles where user_id = v_auth_user_id
  ) then
    raise exception 'Administrator accounts cannot be deleted from student management';
  end if;
  if exists (
    select 1 from public.voter_participation
    where student_id = p_student_id
  ) then
    raise exception 'A student with submitted votes cannot be deleted; disable the account instead';
  end if;

  delete from public.draft_ballots where student_id = p_student_id;
  delete from public.election_eligibility where student_id = p_student_id;
  delete from public.authorized_students where id = p_student_id;

  insert into public.audit_logs (admin_id, action, context)
  values (
    auth.uid(),
    'student.deleted',
    jsonb_build_object('student_id', p_student_id, 'matriculation_number', v_matriculation_number)
  );
end;
$$;

drop policy if exists "Public read elections" on public.elections;
create policy "Public read visible elections"
on public.elections for select
to anon, authenticated
using (is_visible);

drop policy if exists "Public read active positions" on public.positions;
create policy "Public read active visible election positions"
on public.positions for select
to anon, authenticated
using (
  active
  and exists (
    select 1 from public.elections e
    where e.id = positions.election_id
      and e.is_visible
  )
);

drop policy if exists "Public read active candidates" on public.candidates;
create policy "Public read active candidates for visible elections"
on public.candidates for select
to anon, authenticated
using (
  active
  and not disqualified
  and exists (
    select 1 from public.elections e
    where e.id = candidates.election_id
      and e.is_visible
  )
);

drop policy if exists "Public read published announcements" on public.announcements;
create policy "Public read published announcements"
on public.announcements for select
to anon, authenticated
using (
  visible = true
  and published_at is not null
  and published_at <= now()
  and (expires_at is null or expires_at > now())
  and (
    election_id is null
    or exists (
      select 1 from public.elections e
      where e.id = announcements.election_id
        and e.is_visible
    )
  )
);

create or replace function public.get_published_results(p_election_id uuid)
returns table (
  position_id uuid,
  position_title text,
  candidate_id uuid,
  candidate_name text,
  portrait_url text,
  vote_count bigint,
  total_position_votes bigint,
  vote_percentage numeric
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with published as (
    select e.id
    from public.elections e
    where e.id = p_election_id
      and e.status = 'results_published'
      and e.results_visible
      and e.is_visible
  ),
  totals as (
    select p.id as position_id, count(s.ballot_id)::bigint as total_votes
    from public.positions p
    left join public.anonymous_selections s
      on s.election_id = p.election_id
      and s.position_id = p.id
    where p.election_id = p_election_id
    group by p.id
  ),
  candidate_votes as (
    select c.id as candidate_id, count(s.ballot_id)::bigint as votes
    from public.candidates c
    left join public.anonymous_selections s
      on s.election_id = c.election_id
      and s.position_id = c.position_id
      and s.candidate_id = c.id
    where c.election_id = p_election_id
    group by c.id
  )
  select
    p.id,
    p.title,
    c.id,
    c.full_name,
    c.portrait_url,
    cv.votes,
    t.total_votes,
    case
      when t.total_votes = 0 then 0::numeric
      else round(cv.votes::numeric * 100 / t.total_votes, 2)
    end
  from published
  join public.positions p on p.election_id = published.id
  join public.candidates c on c.position_id = p.id and c.election_id = p.election_id
  join candidate_votes cv on cv.candidate_id = c.id
  join totals t on t.position_id = p.id
  order by p.sort_order, c.full_name;
$$;

create or replace function public.get_published_turnout(p_election_id uuid)
returns table (
  eligible_voters bigint,
  finalized_ballots bigint,
  turnout_percentage numeric
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select
    (select count(*)::bigint from public.election_eligibility ee where ee.election_id = e.id and ee.eligible),
    (select count(*)::bigint from public.anonymous_ballots b where b.election_id = e.id),
    case
      when (select count(*) from public.election_eligibility ee where ee.election_id = e.id and ee.eligible) = 0 then 0::numeric
      else round(
        (select count(*)::numeric from public.anonymous_ballots b where b.election_id = e.id) * 100 /
        (select count(*) from public.election_eligibility ee where ee.election_id = e.id and ee.eligible),
        2
      )
    end
  from public.elections e
  where e.id = p_election_id
    and e.status = 'results_published'
    and e.results_visible
    and e.is_visible;
$$;

revoke all on function public.prevent_hidden_election_from_opening() from public, anon, authenticated;
revoke all on function public.set_election_visibility(uuid, boolean) from public, anon;
grant execute on function public.set_election_visibility(uuid, boolean) to authenticated;
revoke all on function public.delete_election(uuid) from public, anon;
grant execute on function public.delete_election(uuid) to authenticated;
revoke all on function public.prepare_authorized_student_deletion(uuid) from public, anon;
grant execute on function public.prepare_authorized_student_deletion(uuid) to authenticated;
revoke all on function public.delete_authorized_student(uuid) from public, anon;
grant execute on function public.delete_authorized_student(uuid) to authenticated;
revoke all on function public.get_published_results(uuid) from public;
grant execute on function public.get_published_results(uuid) to anon, authenticated;
revoke all on function public.get_published_turnout(uuid) from public;
grant execute on function public.get_published_turnout(uuid) to anon, authenticated;

commit;
