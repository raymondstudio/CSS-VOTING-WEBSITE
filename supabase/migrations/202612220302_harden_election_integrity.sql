begin;

do $migration_preflight$
begin
  if to_regclass('public.admin_roles') is null
    or to_regclass('public.authorized_students') is null
    or to_regclass('public.elections') is null
    or to_regclass('public.positions') is null
    or to_regclass('public.candidates') is null
    or to_regclass('public.ballots') is null
    or to_regclass('public.draft_selections') is null
    or to_regclass('public.final_selections') is null
    or to_regclass('public.audit_logs') is null
    or to_regclass('public.election_state_history') is null
  then
    raise exception 'Election foundation tables are missing; inspect migration state and apply 202612220301 before 202612220302';
  end if;
end;
$migration_preflight$;

-- Preserve historical totals while severing voter identity from completed choices.
alter table public.candidates
  add constraint candidates_election_position_id_key unique (election_id, position_id, id);

create temporary table ballot_anonymization_map on commit drop as
select id as old_ballot_id, gen_random_uuid() as anonymous_ballot_id, election_id, student_id, submitted_at
from public.ballots
where submitted_at is not null;

create table public.voter_participation (
  election_id uuid not null references public.elections(id) on delete restrict,
  student_id uuid not null references public.authorized_students(id) on delete restrict,
  voted_at timestamptz not null,
  primary key (election_id, student_id)
);

create table public.election_eligibility (
  election_id uuid not null references public.elections(id) on delete restrict,
  student_id uuid not null references public.authorized_students(id) on delete restrict,
  eligible boolean not null default true,
  configured_at timestamptz not null default now(),
  configured_by uuid references auth.users(id),
  primary key (election_id, student_id)
);

create table public.anonymous_ballots (
  id uuid primary key default gen_random_uuid(),
  election_id uuid not null references public.elections(id) on delete restrict,
  unique (election_id, id)
);

create table public.anonymous_selections (
  ballot_id uuid not null,
  election_id uuid not null,
  position_id uuid not null,
  candidate_id uuid not null,
  primary key (ballot_id, position_id),
  foreign key (election_id, ballot_id)
    references public.anonymous_ballots(election_id, id) on delete cascade,
  foreign key (election_id, position_id)
    references public.positions(election_id, id) on delete restrict,
  foreign key (election_id, position_id, candidate_id)
    references public.candidates(election_id, position_id, id) on delete restrict
);

insert into public.voter_participation (election_id, student_id, voted_at)
select election_id, student_id, submitted_at
from ballot_anonymization_map;

insert into public.election_eligibility (election_id, student_id)
select e.id, s.id
from public.elections e
cross join public.authorized_students s
where s.eligible and s.account_status = 'verified';

insert into public.election_eligibility (election_id, student_id)
select election_id, student_id
from public.voter_participation
on conflict (election_id, student_id) do nothing;

insert into public.anonymous_ballots (id, election_id)
select anonymous_ballot_id, election_id
from ballot_anonymization_map;

insert into public.anonymous_selections (ballot_id, election_id, position_id, candidate_id)
select m.anonymous_ballot_id, b.election_id, s.position_id, s.candidate_id
from ballot_anonymization_map m
join public.ballots b on b.id = m.old_ballot_id
join public.final_selections s on s.ballot_id = b.id;

drop function if exists public.finalize_ballot(uuid, jsonb, text);
drop function if exists public.get_published_results(uuid);
drop function if exists public.transition_election(uuid, public.election_status, timestamptz);
drop function if exists public.get_published_turnout(uuid);
drop function if exists public.get_or_create_draft_ballot(uuid);

drop policy if exists "Students read their ballot" on public.ballots;
drop policy if exists "Students manage drafts" on public.draft_selections;
drop policy if exists "Admins manage elections" on public.elections;
drop policy if exists "Admins manage students" on public.authorized_students;
drop policy if exists "Admins read audit logs" on public.audit_logs;
drop policy if exists "Admins read state history" on public.election_state_history;

drop table public.final_selections;
delete from public.ballots where submitted_at is not null;
alter table public.ballots rename to draft_ballots;
alter table public.draft_selections
  drop constraint if exists draft_selections_ballot_id_fkey,
  drop constraint if exists draft_selections_position_id_fkey,
  drop constraint if exists draft_selections_candidate_id_fkey;

alter table public.draft_ballots
  add constraint draft_ballots_id_election_key unique (id, election_id),
  drop column submitted_at;

alter table public.draft_selections add column election_id uuid;
update public.draft_selections ds
set election_id = b.election_id
from public.draft_ballots b
where b.id = ds.ballot_id;

alter table public.draft_selections
  alter column election_id set not null,
  add constraint draft_selections_ballot_election_fkey
    foreign key (ballot_id, election_id)
    references public.draft_ballots(id, election_id) on delete cascade,
  add constraint draft_selections_position_election_fkey
    foreign key (election_id, position_id)
    references public.positions(election_id, id) on delete restrict,
  add constraint draft_selections_candidate_position_fkey
    foreign key (election_id, position_id, candidate_id)
    references public.candidates(election_id, position_id, id) on delete restrict;

alter table public.draft_ballots
  add constraint draft_ballots_election_fkey
    foreign key (election_id) references public.elections(id) on delete restrict;

alter table public.authorized_students
  add constraint authorized_students_account_status_check
  check (account_status in ('verified', 'suspended', 'disabled'));

alter table public.voter_participation enable row level security;
alter table public.election_eligibility enable row level security;
alter table public.anonymous_ballots enable row level security;
alter table public.anonymous_selections enable row level security;
alter table public.draft_ballots enable row level security;
alter table public.draft_selections enable row level security;

create policy "Students read their draft ballot"
on public.draft_ballots for select
to authenticated
using (
  student_id in (
    select id from public.authorized_students where auth_user_id = auth.uid()
  )
);

create policy "Admins read authorized student records"
on public.authorized_students for select
to authenticated
using (public.is_admin());

create policy "Admins read audit logs"
on public.audit_logs for select
to authenticated
using (public.is_admin());

create policy "Admins read state history"
on public.election_state_history for select
to authenticated
using (public.is_admin());

create policy "Students read and manage their own draft selections"
on public.draft_selections for all
to authenticated
using (
  ballot_id in (
    select b.id
    from public.draft_ballots b
    join public.authorized_students s on s.id = b.student_id
    where s.auth_user_id = auth.uid()
      and not s.password_setup_required
  )
)
with check (
  ballot_id in (
    select b.id
    from public.draft_ballots b
    join public.authorized_students s on s.id = b.student_id
    where s.auth_user_id = auth.uid()
      and not s.password_setup_required
  )
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select exists (
    select 1
    from public.admin_roles
    where user_id = auth.uid()
  );
$$;

create or replace function public.validate_draft_selection()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_ballot public.draft_ballots;
  v_election public.elections;
  v_student public.authorized_students;
begin
  select * into v_ballot
  from public.draft_ballots
  where id = new.ballot_id and election_id = new.election_id;

  if v_ballot.id is null then
    raise exception 'Draft ballot not found';
  end if;

  select * into v_student
  from public.authorized_students
  where id = v_ballot.student_id
  for share;

  if v_student.id is null or not v_student.eligible or v_student.account_status <> 'verified'
     or v_student.password_setup_required then
    raise exception 'Student is not eligible to maintain a draft ballot';
  end if;

  select * into v_election
  from public.elections
  where id = new.election_id
  for share;

  if v_election.id is null or v_election.status <> 'open'
     or now() < v_election.starts_at or now() >= v_election.ends_at then
    raise exception 'Election is not accepting draft selections';
  end if;

  if not exists (
    select 1 from public.election_eligibility ee
    where ee.election_id = new.election_id
      and ee.student_id = v_student.id
      and ee.eligible
  ) then
    raise exception 'Student is not eligible for this election';
  end if;

  if not exists (
    select 1 from public.positions p
    where p.id = new.position_id
      and p.election_id = new.election_id
      and p.active
  ) then
    raise exception 'Position is inactive or belongs to another election';
  end if;

  if not exists (
    select 1 from public.candidates c
    where c.id = new.candidate_id
      and c.position_id = new.position_id
      and c.election_id = new.election_id
      and c.active
      and not c.disqualified
  ) then
    raise exception 'Candidate is inactive, disqualified, or belongs to another position';
  end if;

  return new;
end;
$$;

create trigger draft_selections_validate
before insert or update on public.draft_selections
for each row execute function public.validate_draft_selection();

create or replace function public.get_or_create_draft_ballot(p_election_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_student public.authorized_students;
  v_election public.elections;
  v_ballot_id uuid;
begin
  select * into v_student
  from public.authorized_students
  where auth_user_id = auth.uid()
  for share;

  if v_student.id is null then
    raise exception 'Authenticated user is not linked to an authorized student';
  end if;
  if not v_student.eligible or v_student.account_status <> 'verified' then
    raise exception 'Student is not eligible to vote';
  end if;
  if v_student.password_setup_required then
    raise exception 'Student account setup is incomplete';
  end if;
  if exists (
    select 1 from public.voter_participation
    where election_id = p_election_id and student_id = v_student.id
  ) then
    raise exception 'Ballot has already been submitted';
  end if;

  select * into v_election
  from public.elections
  where id = p_election_id
  for share;

  if v_election.id is null or v_election.status <> 'open'
     or now() < v_election.starts_at or now() >= v_election.ends_at then
    raise exception 'Election is not accepting draft ballots';
  end if;

  if not exists (
    select 1 from public.election_eligibility ee
    where ee.election_id = p_election_id
      and ee.student_id = v_student.id
      and ee.eligible
  ) then
    raise exception 'Student is not eligible for this election';
  end if;

  insert into public.draft_ballots (election_id, student_id)
  values (p_election_id, v_student.id)
  on conflict (election_id, student_id) do nothing;

  select id into v_ballot_id
  from public.draft_ballots
  where election_id = p_election_id and student_id = v_student.id;

  if v_ballot_id is null then
    raise exception 'Unable to create draft ballot';
  end if;

  return v_ballot_id;
end;
$$;

create or replace function public.finalize_ballot(p_election_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_student public.authorized_students;
  v_election public.elections;
  v_ballot_id uuid;
  v_position_count integer;
  v_selection_count integer;
  v_inserted integer;
  v_anonymous_ballot_id uuid;
begin
  select * into v_student
  from public.authorized_students
  where auth_user_id = auth.uid()
  for share;

  if v_student.id is null then
    raise exception 'Authenticated user is not linked to an authorized student';
  end if;
  if not v_student.eligible or v_student.account_status <> 'verified' then
    raise exception 'Student is not eligible to vote';
  end if;
  if v_student.password_setup_required then
    raise exception 'Student account setup is incomplete';
  end if;

  select * into v_election
  from public.elections
  where id = p_election_id
  for share;

  if v_election.id is null or v_election.status <> 'open'
     or now() < v_election.starts_at or now() >= v_election.ends_at then
    raise exception 'Election is not accepting finalized ballots';
  end if;

  if not exists (
    select 1 from public.election_eligibility ee
    where ee.election_id = p_election_id
      and ee.student_id = v_student.id
      and ee.eligible
  ) then
    raise exception 'Student is not eligible for this election';
  end if;

  if exists (
    select 1 from public.voter_participation
    where election_id = p_election_id and student_id = v_student.id
  ) then
    raise exception 'Ballot has already been submitted';
  end if;

  select id into v_ballot_id
  from public.draft_ballots
  where election_id = p_election_id and student_id = v_student.id
  for update;

  if v_ballot_id is null then
    raise exception 'Draft ballot not found';
  end if;

  select count(*) into v_position_count
  from public.positions
  where election_id = p_election_id and active;

  select count(*) into v_selection_count
  from public.draft_selections
  where ballot_id = v_ballot_id
    and election_id = p_election_id
    and exists (
      select 1 from public.positions p
      where p.id = draft_selections.position_id
        and p.election_id = p_election_id
        and p.active
    );

  if v_position_count = 0 or v_selection_count <> v_position_count then
    raise exception 'A valid selection is required for every active position';
  end if;

  if exists (
    select 1
    from public.positions p
    left join public.draft_selections ds
      on ds.ballot_id = v_ballot_id and ds.position_id = p.id
    left join public.candidates c
      on c.id = ds.candidate_id
      and c.position_id = p.id
      and c.election_id = p_election_id
    where p.election_id = p_election_id
      and p.active
      and (
        ds.position_id is null
        or c.id is null
        or not c.active
        or c.disqualified
      )
  ) then
    raise exception 'Draft contains an invalid candidate selection';
  end if;

  insert into public.voter_participation (election_id, student_id, voted_at)
  values (p_election_id, v_student.id, now())
  on conflict (election_id, student_id) do nothing;
  get diagnostics v_inserted = row_count;

  if v_inserted <> 1 then
    raise exception 'Ballot has already been submitted';
  end if;

  insert into public.anonymous_ballots (election_id)
  values (p_election_id)
  returning id into v_anonymous_ballot_id;

  insert into public.anonymous_selections (ballot_id, election_id, position_id, candidate_id)
  select v_anonymous_ballot_id, p_election_id, ds.position_id, ds.candidate_id
  from public.draft_selections ds
  where ds.ballot_id = v_ballot_id
    and ds.election_id = p_election_id
    and exists (
      select 1 from public.positions p
      where p.id = ds.position_id
        and p.election_id = p_election_id
        and p.active
    );

  delete from public.draft_ballots where id = v_ballot_id;
end;
$$;

create or replace function public.transition_election(
  p_election_id uuid,
  p_status public.election_status,
  p_resume_at timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_previous public.election_status;
begin
  if not public.is_admin() then
    raise exception 'Only administrators may change election state';
  end if;
  if p_status is null then
    raise exception 'Election status is required';
  end if;

  select status into v_previous
  from public.elections
  where id = p_election_id
  for update;

  if v_previous is null then
    raise exception 'Election not found';
  end if;

  if not (
    (v_previous = 'upcoming' and p_status = 'open')
    or (v_previous = 'open' and p_status in ('paused', 'closed'))
    or (v_previous = 'paused' and p_status in ('open', 'closed'))
    or (v_previous = 'closed' and p_status = 'results_published')
  ) then
    raise exception 'Invalid election state transition: % -> %', v_previous, p_status;
  end if;

  if p_status = 'open' and (now() < (select starts_at from public.elections where id = p_election_id)
      or now() >= (select ends_at from public.elections where id = p_election_id)) then
    raise exception 'Voting can only be opened within the configured election window';
  end if;

  if p_status = 'open' and (
    not exists (
      select 1 from public.positions p
      where p.election_id = p_election_id and p.active
    )
    or exists (
      select 1
      from public.positions p
      where p.election_id = p_election_id
        and p.active
        and not exists (
          select 1 from public.candidates c
          where c.election_id = p_election_id
            and c.position_id = p.id
            and c.active
            and not c.disqualified
        )
    )
  ) then
    raise exception 'Every active position needs an eligible candidate before voting opens';
  end if;

  if p_status = 'paused' and (p_resume_at is null or p_resume_at <= now()) then
    raise exception 'A future resume date is required when pausing voting';
  end if;

  if v_previous = 'upcoming' and p_status = 'open' then
    insert into public.election_eligibility (election_id, student_id)
    select p_election_id, s.id
    from public.authorized_students s
    where s.eligible and s.account_status = 'verified'
    on conflict (election_id, student_id) do nothing;
  end if;

  update public.elections
  set status = p_status,
      resume_at = case when p_status = 'paused' then p_resume_at else null end,
      results_visible = case when p_status = 'results_published' then true else results_visible end,
      updated_at = now()
  where id = p_election_id;

  insert into public.election_state_history (
    election_id, previous_status, next_status, admin_id, context
  )
  values (
    p_election_id, v_previous, p_status, auth.uid(),
    jsonb_build_object('resume_at', p_resume_at)
  );

  insert into public.audit_logs (admin_id, action, context)
  values (
    auth.uid(),
    'election.status_changed',
    jsonb_build_object(
      'election_id', p_election_id,
      'previous_status', v_previous,
      'next_status', p_status,
      'resume_at', p_resume_at
    )
  );
end;
$$;

create or replace function public.set_results_visibility(
  p_election_id uuid,
  p_visible boolean
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_status public.election_status;
begin
  if not public.is_admin() then
    raise exception 'Only administrators may change result visibility';
  end if;
  if p_visible is null then
    raise exception 'Result visibility must be specified';
  end if;

  select status into v_status
  from public.elections
  where id = p_election_id
  for update;
  if v_status is null or v_status not in ('closed', 'results_published') then
    raise exception 'Results may only be configured after voting closes';
  end if;
  if p_visible and v_status <> 'results_published' then
    raise exception 'Publish election results before making them visible';
  end if;

  update public.elections
  set results_visible = p_visible,
      updated_at = now()
  where id = p_election_id;

  insert into public.audit_logs (admin_id, action, context)
  values (
    auth.uid(),
    'election.results_visibility_changed',
    jsonb_build_object('election_id', p_election_id, 'visible', p_visible)
  );
end;
$$;

create or replace function public.set_election_eligibility(
  p_election_id uuid,
  p_student_id uuid,
  p_eligible boolean
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_status public.election_status;
begin
  if not public.is_admin() then
    raise exception 'Only administrators may change election eligibility';
  end if;

  select status into v_status
  from public.elections
  where id = p_election_id
  for update;
  if v_status is null or v_status not in ('upcoming', 'open', 'paused') then
    raise exception 'Eligibility cannot be changed for this election';
  end if;

  if not exists (select 1 from public.authorized_students where id = p_student_id) then
    raise exception 'Authorized student not found';
  end if;
  if p_eligible and not exists (
    select 1 from public.authorized_students
    where id = p_student_id
      and eligible
      and account_status = 'verified'
  ) then
    raise exception 'Student is not currently authorized to vote';
  end if;

  if not p_eligible and exists (
    select 1 from public.voter_participation
    where election_id = p_election_id and student_id = p_student_id
  ) then
    raise exception 'Eligibility cannot be revoked after a ballot is submitted';
  end if;

  insert into public.election_eligibility (election_id, student_id, eligible, configured_at, configured_by)
  values (p_election_id, p_student_id, p_eligible, now(), auth.uid())
  on conflict (election_id, student_id) do update
  set eligible = excluded.eligible,
      configured_at = excluded.configured_at,
      configured_by = excluded.configured_by;

  insert into public.audit_logs (admin_id, action, context)
  values (
    auth.uid(),
    'student.election_eligibility_changed',
    jsonb_build_object(
      'election_id', p_election_id,
      'student_id', p_student_id,
      'eligible', p_eligible
    )
  );
end;
$$;

create or replace function public.get_student_vote_status(p_election_id uuid)
returns table (eligible boolean, submitted boolean)
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select
    coalesce(
      s.eligible
      and s.account_status = 'verified'
      and not s.password_setup_required
      and ee.eligible,
      false
    ),
    exists (
      select 1
      from public.voter_participation vp
      where vp.election_id = p_election_id
        and vp.student_id = s.id
    )
  from public.authorized_students s
  left join public.election_eligibility ee
    on ee.student_id = s.id
    and ee.election_id = p_election_id
  where s.auth_user_id = auth.uid();
$$;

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
    and e.results_visible;
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

revoke all on function public.validate_draft_selection() from public, anon, authenticated;

revoke all on function public.get_or_create_draft_ballot(uuid) from public, anon;
grant execute on function public.get_or_create_draft_ballot(uuid) to authenticated;

revoke all on function public.finalize_ballot(uuid) from public, anon;
grant execute on function public.finalize_ballot(uuid) to authenticated;

revoke all on function public.transition_election(uuid, public.election_status, timestamptz) from public, anon;
grant execute on function public.transition_election(uuid, public.election_status, timestamptz) to authenticated;

revoke all on function public.set_election_eligibility(uuid, uuid, boolean) from public, anon;
grant execute on function public.set_election_eligibility(uuid, uuid, boolean) to authenticated;

revoke all on function public.set_results_visibility(uuid, boolean) from public, anon;
grant execute on function public.set_results_visibility(uuid, boolean) to authenticated;

revoke all on function public.get_student_vote_status(uuid) from public, anon;
grant execute on function public.get_student_vote_status(uuid) to authenticated;

revoke all on function public.get_published_results(uuid) from public;
grant execute on function public.get_published_results(uuid) to anon, authenticated;

revoke all on function public.get_published_turnout(uuid) from public;
grant execute on function public.get_published_turnout(uuid) to anon, authenticated;

revoke all on public.admin_roles from public, anon, authenticated;
revoke all on public.voter_participation from public, anon, authenticated;
revoke all on public.election_eligibility from public, anon, authenticated;
revoke all on public.anonymous_ballots from public, anon, authenticated;
revoke all on public.anonymous_selections from public, anon, authenticated;
revoke all on public.draft_ballots from public, anon, authenticated;
revoke all on public.draft_selections from public, anon, authenticated;
revoke all on public.authorized_students from public, anon, authenticated;
revoke all on public.elections from public, anon, authenticated;
revoke all on public.audit_logs from public, anon, authenticated;
revoke all on public.election_state_history from public, anon, authenticated;
revoke all on public.positions, public.candidates, public.announcements from public, anon, authenticated;

grant select on public.authorized_students to authenticated;
grant select on public.elections to anon, authenticated;
grant select on public.positions, public.candidates, public.announcements to anon;
grant select, insert, update on public.positions, public.candidates, public.announcements to authenticated;
grant select on public.draft_ballots to authenticated;
grant select, insert, update, delete on public.draft_selections to authenticated;
grant select on public.audit_logs, public.election_state_history to authenticated;

commit;
