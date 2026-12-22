begin;

do $migration_preflight$
begin
  if to_regclass('public.elections') is null
    or to_regclass('public.audit_logs') is null
    or to_regclass('public.voter_participation') is null
    or to_regclass('public.election_eligibility') is null
    or to_regprocedure('public.is_admin()') is null
    or to_regclass('storage.buckets') is null
    or to_regclass('storage.objects') is null
  then
    raise exception 'Election and Supabase Storage foundations are missing; apply and verify migrations 301-303 first';
  end if;
end;
$migration_preflight$;

create or replace function public.create_election(
  p_title text,
  p_starts_at timestamptz,
  p_ends_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_election_id uuid;
begin
  if auth.uid() is null then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;
  if not public.is_admin() then
    raise exception 'Only administrators may create elections';
  end if;
  if p_title is null or length(btrim(p_title)) = 0 or length(btrim(p_title)) > 200
     or p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'Election title and voting window are invalid';
  end if;

  insert into public.elections (title, starts_at, ends_at, created_by)
  values (btrim(p_title), p_starts_at, p_ends_at, auth.uid())
  returning id into v_election_id;

  insert into public.audit_logs (admin_id, action, context)
  values (
    auth.uid(),
    'election.created',
    jsonb_build_object('election_id', v_election_id, 'starts_at', p_starts_at, 'ends_at', p_ends_at)
  );
  return v_election_id;
end;
$$;

create or replace function public.configure_election(
  p_election_id uuid,
  p_title text,
  p_starts_at timestamptz,
  p_ends_at timestamptz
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
    raise exception 'Only administrators may configure elections';
  end if;
  if p_title is null or length(btrim(p_title)) = 0 or length(btrim(p_title)) > 200
     or p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'Election title and voting window are invalid';
  end if;

  select status into v_status
  from public.elections
  where id = p_election_id
  for update;
  if v_status is null then
    raise exception 'Election not found';
  end if;
  if v_status <> 'upcoming' then
    raise exception 'Election configuration is locked after voting opens';
  end if;

  update public.elections
  set title = btrim(p_title),
      starts_at = p_starts_at,
      ends_at = p_ends_at,
      updated_at = now()
  where id = p_election_id;

  insert into public.audit_logs (admin_id, action, context)
  values (
    auth.uid(),
    'election.configuration_changed',
    jsonb_build_object('election_id', p_election_id, 'starts_at', p_starts_at, 'ends_at', p_ends_at)
  );
end;
$$;

create or replace function public.set_student_access(
  p_student_id uuid,
  p_eligible boolean,
  p_account_status text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_previous_eligible boolean;
  v_previous_status text;
begin
  if not public.is_admin() then
    raise exception 'Only administrators may change student access';
  end if;
  if p_eligible is null or p_account_status is null
     or p_account_status not in ('verified', 'suspended', 'disabled') then
    raise exception 'Student access state is invalid';
  end if;

  select eligible, account_status
  into v_previous_eligible, v_previous_status
  from public.authorized_students
  where id = p_student_id
  for update;
  if not found then
    raise exception 'Authorized student not found';
  end if;

  update public.authorized_students
  set eligible = p_eligible,
      account_status = p_account_status,
      updated_at = now()
  where id = p_student_id;

  if not p_eligible or p_account_status <> 'verified' then
    update public.election_eligibility ee
    set eligible = false,
        configured_at = now(),
        configured_by = auth.uid()
    where ee.student_id = p_student_id
      and ee.eligible
      and exists (
        select 1 from public.elections e
        where e.id = ee.election_id
          and e.status in ('upcoming', 'open', 'paused')
      )
      and not exists (
        select 1 from public.voter_participation vp
        where vp.election_id = ee.election_id
          and vp.student_id = ee.student_id
      );
  end if;

  insert into public.audit_logs (admin_id, action, context)
  values (
    auth.uid(),
    'student.access_changed',
    jsonb_build_object(
      'student_id', p_student_id,
      'previous_eligible', v_previous_eligible,
      'eligible', p_eligible,
      'previous_status', v_previous_status,
      'account_status', p_account_status
    )
  );
end;
$$;

create or replace function public.audit_admin_content_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_record_id uuid;
  v_election_id uuid;
  v_election_status public.election_status;
begin
  if not public.is_admin() then
    raise exception 'Only administrators may change election content';
  end if;

  if tg_op = 'DELETE' then
    v_record_id := old.id;
    v_election_id := old.election_id;
  else
    v_record_id := new.id;
    v_election_id := new.election_id;
  end if;

  if tg_table_name = 'positions' then
    select status into v_election_status
    from public.elections
    where id = v_election_id
    for update;
    if v_election_status is distinct from 'upcoming' then
      raise exception 'Positions are locked after voting opens';
    end if;
    if tg_op = 'UPDATE' then
      if old.election_id is distinct from new.election_id then
        if not exists (
          select 1 from public.elections
          where id = old.election_id and status = 'upcoming'
          for update
        ) then
          raise exception 'Positions cannot be moved after voting opens';
        end if;
      end if;
    end if;
  elsif tg_table_name = 'candidates' then
    select status into v_election_status
    from public.elections
    where id = v_election_id
    for update;
    if tg_op = 'INSERT' and v_election_status is distinct from 'upcoming' then
      raise exception 'Candidates cannot be added after voting opens';
    end if;
    if tg_op = 'DELETE' and v_election_status is distinct from 'upcoming' then
      raise exception 'Candidates cannot be deleted after voting opens';
    end if;
    if tg_op = 'UPDATE' then
      if v_election_status in ('closed', 'results_published') then
        raise exception 'Candidates are locked after voting closes';
      end if;
      if old.election_id is distinct from new.election_id then
        if not exists (
          select 1 from public.elections
          where id = old.election_id and status = 'upcoming'
          for update
        ) then
          raise exception 'Candidates cannot be moved after voting opens';
        end if;
      end if;
      if v_election_status in ('open', 'paused') and (
        new.id is distinct from old.id
        or new.election_id is distinct from old.election_id
        or new.position_id is distinct from old.position_id
        or new.full_name is distinct from old.full_name
        or new.portrait_url is distinct from old.portrait_url
        or new.level is distinct from old.level
        or new.biography is distinct from old.biography
        or new.manifesto is distinct from old.manifesto
        or new.active is distinct from old.active
      ) then
        raise exception 'Only candidate disqualification may change after voting opens';
      end if;
    end if;
  end if;

  insert into public.audit_logs (admin_id, action, context)
  values (
    auth.uid(),
    tg_table_name || '.' || lower(tg_op),
    jsonb_build_object('record_id', v_record_id, 'election_id', v_election_id)
  );
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger positions_audit_admin_change
before insert or update or delete on public.positions
for each row execute function public.audit_admin_content_change();

create trigger candidates_audit_admin_change
before insert or update or delete on public.candidates
for each row execute function public.audit_admin_content_change();

create trigger announcements_audit_admin_change
before insert or update or delete on public.announcements
for each row execute function public.audit_admin_content_change();

create or replace function public.get_admin_election_stats(p_election_id uuid)
returns table (
  election_status public.election_status,
  eligible_voters bigint,
  finalized_ballots bigint,
  draft_ballots bigint,
  turnout_percentage numeric
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if not public.is_admin() then
    raise exception 'Only administrators may view election operations';
  end if;

  return query
  select
    e.status,
    stats.eligible_voters,
    stats.finalized_ballots,
    stats.draft_ballots,
    case
      when stats.eligible_voters = 0 then 0::numeric
      else round(stats.finalized_ballots::numeric * 100 / stats.eligible_voters, 2)
    end
  from public.elections e
  cross join lateral (
    select
      (select count(*)::bigint from public.election_eligibility ee
        where ee.election_id = e.id and ee.eligible) as eligible_voters,
      (select count(*)::bigint from public.voter_participation vp
        where vp.election_id = e.id) as finalized_ballots,
      (select count(*)::bigint from public.draft_ballots db
        where db.election_id = e.id) as draft_ballots
  ) stats
  where e.id = p_election_id;
end;
$$;

revoke all on function public.create_election(text, timestamptz, timestamptz) from public, anon;
grant execute on function public.create_election(text, timestamptz, timestamptz) to authenticated;

revoke all on function public.configure_election(uuid, text, timestamptz, timestamptz) from public, anon;
grant execute on function public.configure_election(uuid, text, timestamptz, timestamptz) to authenticated;

revoke all on function public.set_student_access(uuid, boolean, text) from public, anon;
grant execute on function public.set_student_access(uuid, boolean, text) to authenticated;

revoke all on function public.get_admin_election_stats(uuid) from public, anon;
grant execute on function public.get_admin_election_stats(uuid) to authenticated;

revoke all on function public.audit_admin_content_change() from public, anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'candidate-portraits',
  'candidate-portraits',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "Public read candidate portraits"
on storage.objects for select
to anon, authenticated
using (bucket_id = 'candidate-portraits');

create policy "Admins upload candidate portraits"
on storage.objects for insert
to authenticated
with check (bucket_id = 'candidate-portraits' and public.is_admin());

create policy "Admins update candidate portraits"
on storage.objects for update
to authenticated
using (bucket_id = 'candidate-portraits' and public.is_admin())
with check (bucket_id = 'candidate-portraits' and public.is_admin());

create policy "Admins delete candidate portraits"
on storage.objects for delete
to authenticated
using (bucket_id = 'candidate-portraits' and public.is_admin());

commit;
