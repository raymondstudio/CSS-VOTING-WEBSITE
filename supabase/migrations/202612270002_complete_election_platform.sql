begin;

do $migration_preflight$
begin
  if to_regclass('public.admin_roles') is null
    or to_regclass('public.authorized_students') is null
    or to_regclass('public.elections') is null
    or to_regclass('public.positions') is null
    or to_regclass('public.candidates') is null
    or to_regclass('public.draft_ballots') is null
    or to_regclass('public.draft_selections') is null
    or to_regclass('public.anonymous_ballots') is null
    or to_regclass('public.anonymous_selections') is null
    or to_regclass('public.voter_participation') is null
    or to_regclass('public.election_eligibility') is null
    or to_regclass('public.audit_logs') is null
    or to_regclass('public.election_state_history') is null
    or to_regprocedure('public.is_admin()') is null
  then
    raise exception 'Base election platform tables are missing; apply migrations 301-306 first';
  end if;
end;
$migration_preflight$;

-- =============================================================================
-- 1. ADMIN ROLE HIERARCHY & PERMISSIONS
-- =============================================================================

alter table public.admin_roles
  add column if not exists display_name text,
  add column if not exists permissions jsonb not null default jsonb_build_object(
    'manage_students', true,
    'manage_elections', true,
    'manage_positions', true,
    'manage_candidates', true,
    'manage_announcements', true,
    'view_audit_logs', false,
    'view_results', true
  ),
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists updated_by uuid references auth.users(id);

create or replace function public.is_super_admin()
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
      and role = 'super_admin'
  );
$$;

create or replace function public.has_admin_permission(p_permission text)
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
      and (
        role = 'super_admin'
        or (
          role = 'admin'
          and coalesce((permissions ->> p_permission)::boolean, false)
        )
      )
  );
$$;

create or replace function public.get_admin_profile()
returns table (
  user_id uuid,
  role text,
  display_name text,
  permissions jsonb,
  is_super_admin boolean
)
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select
    ar.user_id,
    ar.role,
    ar.display_name,
    case
      when ar.role = 'super_admin' then jsonb_build_object(
        'manage_students', true,
        'manage_elections', true,
        'manage_positions', true,
        'manage_candidates', true,
        'manage_announcements', true,
        'view_audit_logs', true,
        'view_results', true,
        'manage_admins', true,
        'request_corrections', true,
        'approve_corrections', true
      )
      else ar.permissions
    end as permissions,
    (ar.role = 'super_admin') as is_super_admin
  from public.admin_roles ar
  where ar.user_id = auth.uid();
$$;

create or replace function public.list_admin_accounts()
returns table (
  user_id uuid,
  email text,
  display_name text,
  role text,
  permissions jsonb,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if not public.is_super_admin() then
    raise exception 'Only Main Administrators may view administrator accounts';
  end if;

  return query
  select
    ar.user_id,
    u.email::text,
    ar.display_name,
    ar.role,
    ar.permissions,
    ar.created_at,
    ar.updated_at
  from public.admin_roles ar
  left join auth.users u on u.id = ar.user_id
  order by case when ar.role = 'super_admin' then 0 else 1 end, ar.created_at asc;
end;
$$;

create or replace function public.assign_admin_role(
  p_user_id uuid,
  p_role text,
  p_display_name text default null,
  p_permissions jsonb default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_existing public.admin_roles;
  v_super_count integer;
  v_clean_permissions jsonb;
begin
  if not public.is_super_admin() then
    raise exception 'Only Main Administrators may assign or change administrator roles';
  end if;
  if p_user_id is null or p_role not in ('admin', 'super_admin') then
    raise exception 'Valid user ID and role (admin or super_admin) are required';
  end if;
  if not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'Referenced Auth user does not exist';
  end if;

  select * into v_existing
  from public.admin_roles
  where user_id = p_user_id
  for update;

  if v_existing.user_id is not null and v_existing.role = 'super_admin' and p_role = 'admin' then
    select count(*) into v_super_count
    from public.admin_roles
    where role = 'super_admin';
    if v_super_count <= 1 then
      raise exception 'Cannot demote the last remaining Main Administrator';
    end if;
  end if;

  v_clean_permissions := coalesce(
    p_permissions,
    v_existing.permissions,
    jsonb_build_object(
      'manage_students', true,
      'manage_elections', true,
      'manage_positions', true,
      'manage_candidates', true,
      'manage_announcements', true,
      'view_audit_logs', false,
      'view_results', true
    )
  );

  -- Strip elevated keys so regular admins never hold super_admin-only flags in jsonb.
  v_clean_permissions := jsonb_build_object(
    'manage_students', coalesce((v_clean_permissions ->> 'manage_students')::boolean, false),
    'manage_elections', coalesce((v_clean_permissions ->> 'manage_elections')::boolean, false),
    'manage_positions', coalesce((v_clean_permissions ->> 'manage_positions')::boolean, false),
    'manage_candidates', coalesce((v_clean_permissions ->> 'manage_candidates')::boolean, false),
    'manage_announcements', coalesce((v_clean_permissions ->> 'manage_announcements')::boolean, false),
    'view_audit_logs', coalesce((v_clean_permissions ->> 'view_audit_logs')::boolean, false),
    'view_results', coalesce((v_clean_permissions ->> 'view_results')::boolean, false)
  );

  insert into public.admin_roles (user_id, role, display_name, permissions, updated_at, updated_by)
  values (
    p_user_id,
    p_role,
    nullif(btrim(coalesce(p_display_name, '')), ''),
    v_clean_permissions,
    now(),
    auth.uid()
  )
  on conflict (user_id) do update
  set role = excluded.role,
      display_name = coalesce(excluded.display_name, public.admin_roles.display_name),
      permissions = excluded.permissions,
      updated_at = now(),
      updated_by = auth.uid();

  insert into public.audit_logs (admin_id, action, context)
  values (
    auth.uid(),
    'admin.role_assigned',
    jsonb_build_object(
      'target_user_id', p_user_id,
      'previous_role', v_existing.role,
      'next_role', p_role,
      'permissions', v_clean_permissions
    )
  );
end;
$$;

create or replace function public.revoke_admin_role(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_existing public.admin_roles;
  v_super_count integer;
begin
  if not public.is_super_admin() then
    raise exception 'Only Main Administrators may revoke administrator roles';
  end if;
  if p_user_id is null then
    raise exception 'User ID is required';
  end if;

  select * into v_existing
  from public.admin_roles
  where user_id = p_user_id
  for update;
  if v_existing.user_id is null then
    raise exception 'Administrator role not found';
  end if;

  if v_existing.role = 'super_admin' then
    select count(*) into v_super_count
    from public.admin_roles
    where role = 'super_admin';
    if v_super_count <= 1 then
      raise exception 'Cannot revoke the last remaining Main Administrator';
    end if;
  end if;

  delete from public.admin_roles where user_id = p_user_id;

  insert into public.audit_logs (admin_id, action, context)
  values (
    auth.uid(),
    'admin.role_revoked',
    jsonb_build_object(
      'target_user_id', p_user_id,
      'previous_role', v_existing.role
    )
  );
end;
$$;

-- Protect audit_logs as strictly append-only.
revoke insert, update, delete, truncate on public.audit_logs from public, anon, authenticated;
drop policy if exists "Admins read audit logs" on public.audit_logs;
create policy "Authorized admins read audit logs"
on public.audit_logs for select
to authenticated
using (public.has_admin_permission('view_audit_logs'));

-- =============================================================================
-- 2. STUDENT RECORDS ENHANCEMENT & BULK IMPORT
-- =============================================================================

alter table public.authorized_students
  add column if not exists student_id_number text,
  add column if not exists department text,
  add column if not exists level text;

do $student_constraints$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'authorized_students_student_id_number_key'
  ) then
    alter table public.authorized_students
      add constraint authorized_students_student_id_number_key unique (student_id_number);
  end if;
end;
$student_constraints$;

create index if not exists authorized_students_student_id_idx
  on public.authorized_students (student_id_number)
  where student_id_number is not null;

create or replace function public.upsert_single_student(
  p_student_uuid uuid default null,
  p_full_name text default null,
  p_matriculation_number text default null,
  p_student_id_number text default null,
  p_department text default null,
  p_level text default null,
  p_eligible boolean default true,
  p_account_status text default 'verified'
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_matric text;
  v_student_id_code text;
  v_dept text;
  v_lvl text;
  v_name text;
  v_id uuid;
begin
  if not public.has_admin_permission('manage_students') then
    raise exception 'You do not have permission to manage students';
  end if;

  v_name := btrim(coalesce(p_full_name, ''));
  v_matric := upper(regexp_replace(btrim(coalesce(p_matriculation_number, '')), '[[:space:]]+', '', 'g'));
  v_student_id_code := nullif(upper(regexp_replace(btrim(coalesce(p_student_id_number, '')), '[[:space:]]+', '', 'g')), '');
  v_dept := nullif(btrim(coalesce(p_department, '')), '');
  v_lvl := nullif(btrim(coalesce(p_level, '')), '');

  if length(v_name) = 0 or length(v_name) > 200 then
    raise exception 'Full name is required and must be 200 characters or fewer';
  end if;
  if length(v_matric) = 0 or length(v_matric) > 64 then
    raise exception 'Matriculation number is required and must be 64 characters or fewer';
  end if;
  if v_student_id_code is not null and length(v_student_id_code) > 64 then
    raise exception 'Student ID must be 64 characters or fewer';
  end if;
  if v_dept is not null and length(v_dept) > 120 then
    raise exception 'Department must be 120 characters or fewer';
  end if;
  if v_lvl is not null and length(v_lvl) > 40 then
    raise exception 'Level must be 40 characters or fewer';
  end if;
  if p_account_status not in ('verified', 'suspended', 'disabled') then
    raise exception 'Invalid account status';
  end if;

  if p_student_uuid is null then
    insert into public.authorized_students (
      full_name, matriculation_number, student_id_number, department, level, eligible, account_status
    )
    values (
      v_name, v_matric, v_student_id_code, v_dept, v_lvl, coalesce(p_eligible, true), p_account_status
    )
    returning id into v_id;

    insert into public.audit_logs (admin_id, action, context)
    values (
      auth.uid(),
      'student.created',
      jsonb_build_object('student_id', v_id, 'matriculation_number', v_matric)
    );
  else
    update public.authorized_students
    set full_name = v_name,
        matriculation_number = v_matric,
        student_id_number = v_student_id_code,
        department = v_dept,
        level = v_lvl,
        eligible = coalesce(p_eligible, eligible),
        account_status = p_account_status,
        updated_at = now()
    where id = p_student_uuid
    returning id into v_id;

    if v_id is null then
      raise exception 'Authorized student not found';
    end if;

    if not coalesce(p_eligible, true) or p_account_status <> 'verified' then
      update public.election_eligibility ee
      set eligible = false,
          configured_at = now(),
          configured_by = auth.uid()
      where ee.student_id = v_id
        and ee.eligible
        and exists (
          select 1 from public.elections e
          where e.id = ee.election_id
            and e.status in ('draft', 'upcoming', 'open', 'paused')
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
      'student.updated',
      jsonb_build_object('student_id', v_id, 'matriculation_number', v_matric)
    );
  end if;

  return v_id;
end;
$$;

-- Enhanced bulk import supporting full_name, matriculation_number, student_id_number, department, level
-- and explicit update policy: 'skip' | 'fill_empty' | 'update_safe'
create or replace function public.bulk_import_students(
  p_students jsonb,
  p_update_policy text default 'skip'
)
returns table (
  records_received integer,
  inserted integer,
  updated integer,
  skipped integer,
  rejected integer,
  details jsonb
)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_received integer;
  v_inserted integer := 0;
  v_updated integer := 0;
  v_skipped integer := 0;
  v_rejected integer := 0;
  v_rec record;
  v_existing public.authorized_students;
  v_matric text;
  v_name text;
  v_sid text;
  v_dept text;
  v_lvl text;
  v_errors jsonb := '[]'::jsonb;
  v_changed boolean;
begin
  if not public.has_admin_permission('manage_students') then
    raise exception 'You do not have permission to import student records';
  end if;
  if jsonb_typeof(p_students) is distinct from 'array' then
    raise exception 'Student roster must be a JSON array';
  end if;
  if p_update_policy not in ('skip', 'fill_empty', 'update_safe') then
    raise exception 'Invalid update policy. Use skip, fill_empty, or update_safe.';
  end if;

  v_received := jsonb_array_length(p_students);
  if v_received = 0 or v_received > 10000 then
    raise exception 'Student roster must contain between 1 and 10000 records';
  end if;

  for v_rec in
    select
      row_number() over () as row_idx,
      r.full_name,
      r.matriculation_number,
      r.student_id_number,
      r.department,
      r.level
    from jsonb_to_recordset(p_students) as r(
      full_name text,
      matriculation_number text,
      student_id_number text,
      department text,
      level text
    )
  loop
    v_name := btrim(coalesce(v_rec.full_name, ''));
    v_matric := upper(regexp_replace(btrim(coalesce(v_rec.matriculation_number, '')), '[[:space:]]+', '', 'g'));
    v_sid := nullif(upper(regexp_replace(btrim(coalesce(v_rec.student_id_number, '')), '[[:space:]]+', '', 'g')), '');
    v_dept := nullif(btrim(coalesce(v_rec.department, '')), '');
    v_lvl := nullif(btrim(coalesce(v_rec.level, '')), '');

    if length(v_name) = 0 or length(v_name) > 200 or length(v_matric) = 0 or length(v_matric) > 64 then
      v_rejected := v_rejected + 1;
      if jsonb_array_length(v_errors) < 100 then
        v_errors := v_errors || jsonb_build_object(
          'row', v_rec.row_idx,
          'matriculation_number', v_matric,
          'reason', 'Missing or oversized full_name / matriculation_number'
        );
      end if;
      continue;
    end if;

    if (v_sid is not null and length(v_sid) > 64)
       or (v_dept is not null and length(v_dept) > 120)
       or (v_lvl is not null and length(v_lvl) > 40) then
      v_rejected := v_rejected + 1;
      if jsonb_array_length(v_errors) < 100 then
        v_errors := v_errors || jsonb_build_object(
          'row', v_rec.row_idx,
          'matriculation_number', v_matric,
          'reason', 'Optional field exceeds maximum allowed length'
        );
      end if;
      continue;
    end if;

    select * into v_existing
    from public.authorized_students
    where matriculation_number = v_matric
    for update;

    if not found then
      -- Check if student_id_number collides with another student
      if v_sid is not null and exists (
        select 1 from public.authorized_students where student_id_number = v_sid
      ) then
        v_rejected := v_rejected + 1;
        if jsonb_array_length(v_errors) < 100 then
          v_errors := v_errors || jsonb_build_object(
            'row', v_rec.row_idx,
            'matriculation_number', v_matric,
            'reason', 'Student ID already belongs to a different student record'
          );
        end if;
        continue;
      end if;

      insert into public.authorized_students (
        full_name, matriculation_number, student_id_number, department, level
      )
      values (v_name, v_matric, v_sid, v_dept, v_lvl);
      v_inserted := v_inserted + 1;
    else
      if p_update_policy = 'skip' then
        v_skipped := v_skipped + 1;
        continue;
      end if;

      -- Ensure updated student_id_number does not collide with another record
      if v_sid is not null and exists (
        select 1 from public.authorized_students
        where student_id_number = v_sid and id <> v_existing.id
      ) then
        v_rejected := v_rejected + 1;
        if jsonb_array_length(v_errors) < 100 then
          v_errors := v_errors || jsonb_build_object(
            'row', v_rec.row_idx,
            'matriculation_number', v_matric,
            'reason', 'Student ID conflict with another student record'
          );
        end if;
        continue;
      end if;

      v_changed := false;
      if p_update_policy = 'fill_empty' then
        if (v_existing.student_id_number is null and v_sid is not null)
           or (v_existing.department is null and v_dept is not null)
           or (v_existing.level is null and v_lvl is not null) then
          update public.authorized_students
          set student_id_number = coalesce(student_id_number, v_sid),
              department = coalesce(department, v_dept),
              level = coalesce(level, v_lvl),
              updated_at = now()
          where id = v_existing.id;
          v_changed := true;
        end if;
      elsif p_update_policy = 'update_safe' then
        -- Never overwrites auth_user_id, eligible, account_status, password_setup_required, or email_setup_required
        if (v_existing.full_name is distinct from v_name)
           or (v_sid is not null and v_existing.student_id_number is distinct from v_sid)
           or (v_dept is not null and v_existing.department is distinct from v_dept)
           or (v_lvl is not null and v_existing.level is distinct from v_lvl) then
          update public.authorized_students
          set full_name = v_name,
              student_id_number = coalesce(v_sid, student_id_number),
              department = coalesce(v_dept, department),
              level = coalesce(v_lvl, level),
              updated_at = now()
          where id = v_existing.id;
          v_changed := true;
        end if;
      end if;

      if v_changed then
        v_updated := v_updated + 1;
      else
        v_skipped := v_skipped + 1;
      end if;
    end if;
  end loop;

  insert into public.audit_logs (admin_id, action, context)
  values (
    auth.uid(),
    'student.roster_bulk_imported',
    jsonb_build_object(
      'records_received', v_received,
      'inserted', v_inserted,
      'updated', v_updated,
      'skipped', v_skipped,
      'rejected', v_rejected,
      'update_policy', p_update_policy
    )
  );

  return query
  select v_received, v_inserted, v_updated, v_skipped, v_rejected, v_errors;
end;
$$;

-- =============================================================================
-- 3. ELECTIONS, POSITIONS & MULTI-SELECTION SUPPORT
-- =============================================================================

alter table public.elections
  add column if not exists description text;

alter table public.positions
  add column if not exists description text,
  add column if not exists max_selections integer not null default 1;

do $pos_constraints$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'positions_max_selections_check'
  ) then
    alter table public.positions
      add constraint positions_max_selections_check
      check (max_selections >= 1 and max_selections <= 20);
  end if;
end;
$pos_constraints$;

-- Allow multiple selections per position when max_selections > 1.
alter table public.draft_selections
  drop constraint if exists draft_selections_pkey;
alter table public.draft_selections
  add primary key (ballot_id, position_id, candidate_id);

alter table public.anonymous_selections
  drop constraint if exists anonymous_selections_pkey;
alter table public.anonymous_selections
  add primary key (ballot_id, position_id, candidate_id);

-- Update create_election with description, initial status (draft or upcoming), and visibility.
create or replace function public.create_election(
  p_title text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_description text default null,
  p_status public.election_status default 'draft',
  p_is_visible boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_election_id uuid;
begin
  if not public.has_admin_permission('manage_elections') then
    raise exception 'You do not have permission to create elections';
  end if;
  if p_title is null or length(btrim(p_title)) = 0 or length(btrim(p_title)) > 200
     or p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'Election title and voting window are invalid';
  end if;
  if p_status not in ('draft', 'upcoming') then
    raise exception 'New elections must start as draft or upcoming';
  end if;

  insert into public.elections (
    title, description, status, is_visible, starts_at, ends_at, created_by
  )
  values (
    btrim(p_title),
    nullif(btrim(coalesce(p_description, '')), ''),
    p_status,
    case when p_status = 'draft' then false else coalesce(p_is_visible, true) end,
    p_starts_at,
    p_ends_at,
    auth.uid()
  )
  returning id into v_election_id;

  insert into public.audit_logs (admin_id, action, context)
  values (
    auth.uid(),
    'election.created',
    jsonb_build_object(
      'election_id', v_election_id,
      'status', p_status,
      'is_visible', case when p_status = 'draft' then false else coalesce(p_is_visible, true) end,
      'starts_at', p_starts_at,
      'ends_at', p_ends_at
    )
  );
  return v_election_id;
end;
$$;

-- Update configure_election to allow editing draft and upcoming elections + description.
create or replace function public.configure_election(
  p_election_id uuid,
  p_title text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_description text default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_status public.election_status;
begin
  if not public.has_admin_permission('manage_elections') then
    raise exception 'You do not have permission to configure elections';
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
  if v_status not in ('draft', 'upcoming') then
    raise exception 'Election configuration is locked after voting opens';
  end if;

  update public.elections
  set title = btrim(p_title),
      description = nullif(btrim(coalesce(p_description, '')), ''),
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

-- Update transition_election to support draft <-> upcoming and archiving.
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
  v_visible boolean;
begin
  if not public.has_admin_permission('manage_elections') then
    raise exception 'You do not have permission to change election state';
  end if;
  if p_status is null then
    raise exception 'Election status is required';
  end if;

  select status, is_visible into v_previous, v_visible
  from public.elections
  where id = p_election_id
  for update;

  if v_previous is null then
    raise exception 'Election not found';
  end if;

  if not (
    (v_previous = 'draft' and p_status = 'upcoming')
    or (v_previous = 'upcoming' and p_status in ('draft', 'open', 'archived'))
    or (v_previous = 'open' and p_status in ('paused', 'closed'))
    or (v_previous = 'paused' and p_status in ('open', 'closed'))
    or (v_previous = 'closed' and p_status in ('results_published', 'archived'))
    or (v_previous = 'results_published' and p_status = 'archived')
  ) then
    raise exception 'Invalid election state transition: % -> %', v_previous, p_status;
  end if;

  if p_status = 'open' and not v_visible then
    raise exception 'Publish and make the election visible before opening voting';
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

  if v_previous in ('draft', 'upcoming') and p_status = 'open' then
    insert into public.election_eligibility (election_id, student_id)
    select p_election_id, s.id
    from public.authorized_students s
    where s.eligible and s.account_status = 'verified'
    on conflict (election_id, student_id) do nothing;
  end if;

  update public.elections
  set status = p_status,
      is_visible = case
        when p_status = 'draft' then false
        when p_status = 'upcoming' and v_previous = 'draft' then true
        when p_status = 'archived' then false
        else is_visible
      end,
      resume_at = case when p_status = 'paused' then p_resume_at else null end,
      results_visible = case
        when p_status = 'results_published' then true
        when p_status in ('draft', 'archived') then false
        else results_visible
      end,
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

-- Safe delete: allows deleting empty draft or upcoming elections with no ballot activity.
create or replace function public.delete_election(p_election_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_election public.elections;
begin
  if not public.has_admin_permission('manage_elections') then
    raise exception 'You do not have permission to delete elections';
  end if;

  select * into v_election
  from public.elections
  where id = p_election_id
  for update;
  if v_election.id is null then
    raise exception 'Election not found';
  end if;
  if v_election.status not in ('draft', 'upcoming') then
    raise exception 'Only draft or upcoming elections can be deleted; archive this election instead';
  end if;
  if exists (select 1 from public.voter_participation where election_id = p_election_id)
    or exists (select 1 from public.anonymous_ballots where election_id = p_election_id)
    or exists (select 1 from public.draft_ballots where election_id = p_election_id)
  then
    raise exception 'An election with ballot activity cannot be deleted; archive or hide it instead';
  end if;

  delete from public.election_eligibility where election_id = p_election_id;
  delete from public.candidates where election_id = p_election_id;
  delete from public.positions where election_id = p_election_id;
  delete from public.elections where id = p_election_id;

  insert into public.audit_logs (admin_id, action, context)
  values (
    auth.uid(),
    'election.deleted',
    jsonb_build_object('election_id', p_election_id, 'title', v_election.title, 'status', v_election.status)
  );
end;
$$;

-- Allow position/candidate edits during draft and upcoming states.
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
    if not public.has_admin_permission('manage_positions') then
      raise exception 'You do not have permission to manage positions';
    end if;
    select status into v_election_status
    from public.elections
    where id = v_election_id
    for update;
    if v_election_status not in ('draft', 'upcoming') then
      raise exception 'Positions are locked after voting opens';
    end if;
  elsif tg_table_name = 'candidates' then
    if not public.has_admin_permission('manage_candidates') then
      raise exception 'You do not have permission to manage candidates';
    end if;
    select status into v_election_status
    from public.elections
    where id = v_election_id
    for update;
    if tg_op = 'INSERT' and v_election_status not in ('draft', 'upcoming') then
      raise exception 'Candidates cannot be added after voting opens';
    end if;
    if tg_op = 'DELETE' and v_election_status not in ('draft', 'upcoming') then
      raise exception 'Candidates cannot be deleted after voting opens';
    end if;
    if tg_op = 'UPDATE' then
      if v_election_status in ('closed', 'results_published', 'archived') then
        raise exception 'Candidates are locked after voting closes';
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
  elsif tg_table_name = 'announcements' then
    if not public.has_admin_permission('manage_announcements') then
      raise exception 'You do not have permission to manage announcements';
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

-- Update draft selection validation to enforce max_selections per position.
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
  v_max_selections integer;
  v_existing_count integer;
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

  if v_student.id is null or not v_student.eligible
     or v_student.account_status <> 'verified'
     or v_student.password_setup_required
     or v_student.email_setup_required then
    raise exception 'Student account setup is incomplete';
  end if;

  select * into v_election
  from public.elections
  where id = new.election_id
  for share;

  if v_election.id is null or v_election.status <> 'open'
     or not v_election.is_visible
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

  select p.max_selections into v_max_selections
  from public.positions p
  where p.id = new.position_id
    and p.election_id = new.election_id
    and p.active;
  if v_max_selections is null then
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

  select count(*) into v_existing_count
  from public.draft_selections ds
  where ds.ballot_id = new.ballot_id
    and ds.position_id = new.position_id
    and ds.candidate_id <> new.candidate_id;

  if v_existing_count >= v_max_selections then
    raise exception 'Maximum of % candidate selection(s) allowed for this position', v_max_selections;
  end if;

  return new;
end;
$$;

-- Update finalize_ballot to support max_selections >= 1 cleanly.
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
  if v_student.password_setup_required or v_student.email_setup_required then
    raise exception 'Student account setup is incomplete';
  end if;

  select * into v_election
  from public.elections
  where id = p_election_id
  for share;

  if v_election.id is null or v_election.status <> 'open'
     or not v_election.is_visible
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

  if not exists (
    select 1 from public.positions
    where election_id = p_election_id and active
  ) then
    raise exception 'No active positions configured for this election';
  end if;

  -- Every active position must have between 1 and max_selections valid candidates.
  if exists (
    select 1
    from public.positions p
    where p.election_id = p_election_id
      and p.active
      and (
        (select count(*) from public.draft_selections ds
          where ds.ballot_id = v_ballot_id and ds.position_id = p.id) < 1
        or (select count(*) from public.draft_selections ds
          where ds.ballot_id = v_ballot_id and ds.position_id = p.id) > p.max_selections
      )
  ) then
    raise exception 'A valid selection is required for every active position';
  end if;

  if exists (
    select 1
    from public.draft_selections ds
    left join public.candidates c
      on c.id = ds.candidate_id
      and c.position_id = ds.position_id
      and c.election_id = p_election_id
    where ds.ballot_id = v_ballot_id
      and (c.id is null or not c.active or c.disqualified)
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

-- Public RLS: only show visible non-draft, non-archived elections to students/public.
drop policy if exists "Public read visible elections" on public.elections;
create policy "Public read visible elections"
on public.elections for select
to anon, authenticated
using (is_visible and status not in ('draft', 'archived'));

create policy "Admins read all elections"
on public.elections for select
to authenticated
using (public.is_admin());

-- =============================================================================
-- 4. APPROVED ELECTION RESULTS CORRECTIONS (NON-DESTRUCTIVE, AUDITABLE)
-- =============================================================================

create table if not exists public.result_corrections (
  id uuid primary key default gen_random_uuid(),
  election_id uuid not null references public.elections(id) on delete restrict,
  position_id uuid not null,
  candidate_id uuid not null,
  adjustment_delta integer not null check (adjustment_delta <> 0),
  category text not null check (category in ('verified_recount', 'approved_reconciliation', 'data_entry_correction')),
  explanation text not null check (length(btrim(explanation)) >= 10 and length(btrim(explanation)) <= 2000),
  status text not null default 'pending_approval' check (status in ('pending_approval', 'approved', 'rejected')),
  requested_by uuid not null references auth.users(id),
  reviewed_by uuid references auth.users(id),
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  review_note text,
  foreign key (election_id, position_id, candidate_id)
    references public.candidates(election_id, position_id, id) on delete restrict
);

alter table public.result_corrections enable row level security;
revoke all on public.result_corrections from public, anon, authenticated;

create index if not exists result_corrections_election_idx
  on public.result_corrections (election_id, candidate_id, status);

create or replace function public.request_result_correction(
  p_election_id uuid,
  p_position_id uuid,
  p_candidate_id uuid,
  p_adjustment_delta integer,
  p_category text,
  p_explanation text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_status public.election_status;
  v_raw_votes bigint;
  v_approved_delta bigint;
  v_eligible_voters bigint;
  v_projected bigint;
  v_correction_id uuid;
begin
  if not public.is_super_admin() then
    raise exception 'Only Main Administrators may request result corrections';
  end if;
  if p_adjustment_delta is null or p_adjustment_delta = 0 then
    raise exception 'Adjustment delta must be a non-zero integer';
  end if;
  if p_category not in ('verified_recount', 'approved_reconciliation', 'data_entry_correction') then
    raise exception 'Invalid correction category';
  end if;
  if p_explanation is null or length(btrim(p_explanation)) < 10 or length(btrim(p_explanation)) > 2000 then
    raise exception 'A detailed explanation (10-2000 characters) is required';
  end if;

  select status into v_status
  from public.elections
  where id = p_election_id
  for update;
  if v_status is null or v_status not in ('closed', 'results_published') then
    raise exception 'Result corrections may only be requested after voting closes';
  end if;

  if not exists (
    select 1 from public.candidates
    where id = p_candidate_id and position_id = p_position_id and election_id = p_election_id
  ) then
    raise exception 'Candidate does not belong to the specified election and position';
  end if;

  select count(*) into v_raw_votes
  from public.anonymous_selections
  where election_id = p_election_id and position_id = p_position_id and candidate_id = p_candidate_id;

  select coalesce(sum(adjustment_delta), 0) into v_approved_delta
  from public.result_corrections
  where election_id = p_election_id and position_id = p_position_id
    and candidate_id = p_candidate_id and status = 'approved';

  select count(*) into v_eligible_voters
  from public.election_eligibility
  where election_id = p_election_id and eligible;

  v_projected := v_raw_votes + v_approved_delta + p_adjustment_delta;
  if v_projected < 0 then
    raise exception 'Correction would reduce candidate total below zero (projected: %)', v_projected;
  end if;
  if v_eligible_voters > 0 and v_projected > v_eligible_voters then
    raise exception 'Correction would exceed eligible voters (% > %)', v_projected, v_eligible_voters;
  end if;

  insert into public.result_corrections (
    election_id, position_id, candidate_id, adjustment_delta, category, explanation, requested_by
  )
  values (
    p_election_id, p_position_id, p_candidate_id, p_adjustment_delta, p_category, btrim(p_explanation), auth.uid()
  )
  returning id into v_correction_id;

  insert into public.audit_logs (admin_id, action, context)
  values (
    auth.uid(),
    'results.correction_requested',
    jsonb_build_object(
      'correction_id', v_correction_id,
      'election_id', p_election_id,
      'position_id', p_position_id,
      'candidate_id', p_candidate_id,
      'adjustment_delta', p_adjustment_delta,
      'category', p_category
    )
  );

  return v_correction_id;
end;
$$;

create or replace function public.review_result_correction(
  p_correction_id uuid,
  p_decision text,
  p_review_note text default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_corr public.result_corrections;
  v_raw_votes bigint;
  v_approved_delta bigint;
  v_eligible_voters bigint;
  v_projected bigint;
begin
  if not public.is_super_admin() then
    raise exception 'Only Main Administrators may approve or reject result corrections';
  end if;
  if p_decision not in ('approved', 'rejected') then
    raise exception 'Decision must be approved or rejected';
  end if;

  select * into v_corr
  from public.result_corrections
  where id = p_correction_id
  for update;
  if v_corr.id is null then
    raise exception 'Correction request not found';
  end if;
  if v_corr.status <> 'pending_approval' then
    raise exception 'Correction request has already been reviewed';
  end if;

  if p_decision = 'approved' then
    select count(*) into v_raw_votes
    from public.anonymous_selections
    where election_id = v_corr.election_id
      and position_id = v_corr.position_id
      and candidate_id = v_corr.candidate_id;

    select coalesce(sum(adjustment_delta), 0) into v_approved_delta
    from public.result_corrections
    where election_id = v_corr.election_id
      and position_id = v_corr.position_id
      and candidate_id = v_corr.candidate_id
      and status = 'approved';

    select count(*) into v_eligible_voters
    from public.election_eligibility
    where election_id = v_corr.election_id and eligible;

    v_projected := v_raw_votes + v_approved_delta + v_corr.adjustment_delta;
    if v_projected < 0 then
      raise exception 'Approval would reduce candidate total below zero';
    end if;
    if v_eligible_voters > 0 and v_projected > v_eligible_voters then
      raise exception 'Approval would exceed eligible voter count';
    end if;
  end if;

  update public.result_corrections
  set status = p_decision,
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      review_note = nullif(btrim(coalesce(p_review_note, '')), '')
  where id = p_correction_id;

  insert into public.audit_logs (admin_id, action, context)
  values (
    auth.uid(),
    'results.correction_' || p_decision,
    jsonb_build_object(
      'correction_id', p_correction_id,
      'election_id', v_corr.election_id,
      'candidate_id', v_corr.candidate_id,
      'adjustment_delta', v_corr.adjustment_delta,
      'review_note', nullif(btrim(coalesce(p_review_note, '')), '')
    )
  );
end;
$$;

create or replace function public.get_admin_results_with_corrections(p_election_id uuid)
returns table (
  position_id uuid,
  position_title text,
  candidate_id uuid,
  candidate_name text,
  raw_vote_count bigint,
  approved_correction_delta bigint,
  pending_correction_delta bigint,
  corrected_vote_count bigint,
  total_position_corrected_votes bigint,
  vote_percentage numeric
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if not public.has_admin_permission('view_results') then
    raise exception 'You do not have permission to view election results';
  end if;

  return query
  with candidate_raw as (
    select
      c.id as candidate_id,
      c.position_id,
      count(s.ballot_id)::bigint as raw_votes
    from public.candidates c
    left join public.anonymous_selections s
      on s.election_id = c.election_id
      and s.position_id = c.position_id
      and s.candidate_id = c.id
    where c.election_id = p_election_id
    group by c.id, c.position_id
  ),
  candidate_corr as (
    select
      rc.candidate_id,
      coalesce(sum(rc.adjustment_delta) filter (where rc.status = 'approved'), 0)::bigint as approved_delta,
      coalesce(sum(rc.adjustment_delta) filter (where rc.status = 'pending_approval'), 0)::bigint as pending_delta
    from public.result_corrections rc
    where rc.election_id = p_election_id
    group by rc.candidate_id
  ),
  combined as (
    select
      cr.position_id,
      cr.candidate_id,
      cr.raw_votes,
      coalesce(cc.approved_delta, 0)::bigint as approved_delta,
      coalesce(cc.pending_delta, 0)::bigint as pending_delta,
      (cr.raw_votes + coalesce(cc.approved_delta, 0))::bigint as corrected_votes
    from candidate_raw cr
    left join candidate_corr cc on cc.candidate_id = cr.candidate_id
  ),
  pos_totals as (
    select
      cb.position_id,
      sum(cb.corrected_votes)::bigint as total_corrected
    from combined cb
    group by cb.position_id
  )
  select
    p.id,
    p.title,
    c.id,
    c.full_name,
    cb.raw_votes,
    cb.approved_delta,
    cb.pending_delta,
    cb.corrected_votes,
    pt.total_corrected,
    case
      when pt.total_corrected <= 0 then 0::numeric
      else round(cb.corrected_votes::numeric * 100 / pt.total_corrected, 2)
    end
  from public.positions p
  join public.candidates c on c.position_id = p.id and c.election_id = p.election_id
  join combined cb on cb.candidate_id = c.id
  join pos_totals pt on pt.position_id = p.id
  where p.election_id = p_election_id
  order by p.sort_order, c.full_name;
end;
$$;

create or replace function public.list_result_corrections(p_election_id uuid)
returns table (
  id uuid,
  position_id uuid,
  position_title text,
  candidate_id uuid,
  candidate_name text,
  adjustment_delta integer,
  category text,
  explanation text,
  status text,
  requested_by uuid,
  reviewed_by uuid,
  requested_at timestamptz,
  reviewed_at timestamptz,
  review_note text
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if not public.has_admin_permission('view_results') then
    raise exception 'You do not have permission to view result corrections';
  end if;

  return query
  select
    rc.id,
    rc.position_id,
    p.title,
    rc.candidate_id,
    c.full_name,
    rc.adjustment_delta,
    rc.category,
    rc.explanation,
    rc.status,
    rc.requested_by,
    rc.reviewed_by,
    rc.requested_at,
    rc.reviewed_at,
    rc.review_note
  from public.result_corrections rc
  join public.positions p on p.id = rc.position_id
  join public.candidates c on c.id = rc.candidate_id
  where rc.election_id = p_election_id
  order by rc.requested_at desc;
end;
$$;

-- Update published results RPC to surface raw vs approved correction delta cleanly.
drop function if exists public.get_published_results(uuid);
create or replace function public.get_published_results(p_election_id uuid)
returns table (
  position_id uuid,
  position_title text,
  candidate_id uuid,
  candidate_name text,
  portrait_url text,
  raw_vote_count bigint,
  correction_delta bigint,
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
  candidate_raw as (
    select
      c.id as candidate_id,
      c.position_id,
      count(s.ballot_id)::bigint as raw_votes
    from public.candidates c
    left join public.anonymous_selections s
      on s.election_id = c.election_id
      and s.position_id = c.position_id
      and s.candidate_id = c.id
    where c.election_id = p_election_id
    group by c.id, c.position_id
  ),
  candidate_corr as (
    select
      rc.candidate_id,
      coalesce(sum(rc.adjustment_delta), 0)::bigint as approved_delta
    from public.result_corrections rc
    where rc.election_id = p_election_id
      and rc.status = 'approved'
    group by rc.candidate_id
  ),
  combined as (
    select
      cr.position_id,
      cr.candidate_id,
      cr.raw_votes,
      coalesce(cc.approved_delta, 0)::bigint as approved_delta,
      (cr.raw_votes + coalesce(cc.approved_delta, 0))::bigint as corrected_votes
    from candidate_raw cr
    left join candidate_corr cc on cc.candidate_id = cr.candidate_id
  ),
  totals as (
    select
      cb.position_id,
      sum(cb.corrected_votes)::bigint as total_votes
    from combined cb
    group by cb.position_id
  )
  select
    p.id,
    p.title,
    c.id,
    c.full_name,
    c.portrait_url,
    cb.raw_votes,
    cb.approved_delta,
    cb.corrected_votes,
    t.total_votes,
    case
      when t.total_votes <= 0 then 0::numeric
      else round(cb.corrected_votes::numeric * 100 / t.total_votes, 2)
    end
  from published
  join public.positions p on p.election_id = published.id
  join public.candidates c on c.position_id = p.id and c.election_id = p.election_id
  join combined cb on cb.candidate_id = c.id
  join totals t on t.position_id = p.id
  order by p.sort_order, c.full_name;
$$;

-- Grants for new/updated functions
revoke all on function public.is_super_admin() from public, anon;
grant execute on function public.is_super_admin() to authenticated;

revoke all on function public.has_admin_permission(text) from public, anon;
grant execute on function public.has_admin_permission(text) to authenticated;

revoke all on function public.get_admin_profile() from public, anon;
grant execute on function public.get_admin_profile() to authenticated;

revoke all on function public.list_admin_accounts() from public, anon;
grant execute on function public.list_admin_accounts() to authenticated;

revoke all on function public.assign_admin_role(uuid, text, text, jsonb) from public, anon;
grant execute on function public.assign_admin_role(uuid, text, text, jsonb) to authenticated;

revoke all on function public.revoke_admin_role(uuid) from public, anon;
grant execute on function public.revoke_admin_role(uuid) to authenticated;

revoke all on function public.upsert_single_student(uuid, text, text, text, text, text, boolean, text) from public, anon;
grant execute on function public.upsert_single_student(uuid, text, text, text, text, text, boolean, text) to authenticated;

revoke all on function public.bulk_import_students(jsonb, text) from public, anon;
grant execute on function public.bulk_import_students(jsonb, text) to authenticated;

revoke all on function public.create_election(text, timestamptz, timestamptz, text, public.election_status, boolean) from public, anon;
grant execute on function public.create_election(text, timestamptz, timestamptz, text, public.election_status, boolean) to authenticated;

revoke all on function public.configure_election(uuid, text, timestamptz, timestamptz, text) from public, anon;
grant execute on function public.configure_election(uuid, text, timestamptz, timestamptz, text) to authenticated;

revoke all on function public.request_result_correction(uuid, uuid, uuid, integer, text, text) from public, anon;
grant execute on function public.request_result_correction(uuid, uuid, uuid, integer, text, text) to authenticated;

revoke all on function public.review_result_correction(uuid, text, text) from public, anon;
grant execute on function public.review_result_correction(uuid, text, text) to authenticated;

revoke all on function public.get_admin_results_with_corrections(uuid) from public, anon;
grant execute on function public.get_admin_results_with_corrections(uuid) to authenticated;

revoke all on function public.list_result_corrections(uuid) from public, anon;
grant execute on function public.list_result_corrections(uuid) to authenticated;

revoke all on function public.get_published_results(uuid) from public;
grant execute on function public.get_published_results(uuid) to anon, authenticated;

commit;
