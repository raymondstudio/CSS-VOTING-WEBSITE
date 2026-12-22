begin;

do $migration_preflight$
begin
  if to_regclass('public.authorized_students') is null
    or to_regclass('public.admin_roles') is null
    or to_regclass('public.audit_logs') is null
    or to_regprocedure('public.is_admin()') is null
  then
    raise exception 'Election foundation is missing; apply and verify migrations 301 and 302 first';
  end if;
end;
$migration_preflight$;

create table public.student_activation_codes (
  id bigint generated always as identity primary key,
  student_id uuid not null references public.authorized_students(id) on delete cascade,
  code_hash text not null check (code_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  redeemed_at timestamptz,
  revoked_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  constraint activation_code_one_terminal_state
    check (redeemed_at is null or revoked_at is null)
);

create unique index student_activation_codes_one_pending
on public.student_activation_codes (student_id)
where redeemed_at is null and revoked_at is null;

alter table public.student_activation_codes enable row level security;
revoke all on public.student_activation_codes from public, anon, authenticated;

create or replace function public.provision_student_auth(
  p_student_id uuid,
  p_auth_user_id uuid,
  p_code_hash text,
  p_expires_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_student public.authorized_students;
begin
  if not public.is_admin() then
    raise exception 'Only administrators may provision student accounts';
  end if;
  if p_student_id is null or p_auth_user_id is null
     or p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$'
     or p_expires_at is null
     or p_expires_at <= now()
     or p_expires_at > now() + interval '48 hours' then
    raise exception 'Activation code parameters are invalid';
  end if;

  select * into v_student
  from public.authorized_students
  where id = p_student_id
  for update;

  if v_student.id is null then
    raise exception 'Authorized student not found';
  end if;
  if not v_student.eligible or v_student.account_status <> 'verified' then
    raise exception 'Student is not eligible for account provisioning';
  end if;
  if v_student.auth_user_id is not null then
    raise exception 'Student account is already provisioned';
  end if;

  update public.student_activation_codes
  set revoked_at = now()
  where student_id = p_student_id
    and redeemed_at is null
    and revoked_at is null;

  update public.authorized_students
  set auth_user_id = p_auth_user_id,
      password_setup_required = true,
      updated_at = now()
  where id = p_student_id;

  insert into public.student_activation_codes (
    student_id, code_hash, expires_at, created_by
  )
  values (p_student_id, p_code_hash, p_expires_at, auth.uid());

  insert into public.audit_logs (admin_id, action, context)
  values (
    auth.uid(),
    'student.account_provisioned',
    jsonb_build_object('student_id', p_student_id, 'expires_at', p_expires_at)
  );
end;
$$;

create or replace function public.redeem_student_activation_code(p_code_hash text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_student_id uuid;
  v_code_id bigint;
begin
  if p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Activation code is invalid or expired';
  end if;

  select id into v_student_id
  from public.authorized_students
  where auth_user_id = auth.uid()
    and password_setup_required
    and eligible
    and account_status = 'verified'
  for update;

  if v_student_id is null then
    raise exception 'Student account is not eligible for activation';
  end if;

  update public.student_activation_codes
  set redeemed_at = now()
  where student_id = v_student_id
    and code_hash = p_code_hash
    and expires_at > now()
    and redeemed_at is null
    and revoked_at is null
  returning id into v_code_id;

  if v_code_id is null then
    raise exception 'Activation code is invalid, expired, or already used';
  end if;
end;
$$;

create or replace function public.complete_student_password_setup()
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_student_id uuid;
begin
  select id into v_student_id
  from public.authorized_students
  where auth_user_id = auth.uid()
    and password_setup_required
  for update;

  if v_student_id is null then
    raise exception 'Student password setup is not pending';
  end if;
  if not exists (
    select 1
    from public.student_activation_codes
    where student_id = v_student_id
      and redeemed_at is not null
      and revoked_at is null
  ) then
    raise exception 'A redeemed activation code is required';
  end if;

  update public.authorized_students
  set password_setup_required = false,
      updated_at = now()
  where id = v_student_id;
end;
$$;

create or replace function public.import_authorized_students(
  p_students jsonb,
  p_update_existing_names boolean default false
)
returns table (records_received integer, inserted integer, updated integer, unchanged integer)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_invalid_count integer;
  v_duplicate_count integer;
  v_inserted integer := 0;
  v_updated integer := 0;
  v_received integer;
begin
  if not public.is_admin() then
    raise exception 'Only administrators may import student records';
  end if;
  if jsonb_typeof(p_students) is distinct from 'array' then
    raise exception 'Student roster must be a JSON array';
  end if;

  v_received := jsonb_array_length(p_students);
  if v_received = 0 or v_received > 10000 then
    raise exception 'Student roster must contain between 1 and 10000 records';
  end if;
  if p_update_existing_names is null then
    raise exception 'Name-update policy must be specified';
  end if;

  with roster as (
    select
      btrim(r.full_name) as full_name,
      upper(regexp_replace(btrim(r.matriculation_number), '[[:space:]]+', '', 'g')) as matriculation_number
    from jsonb_to_recordset(p_students)
      as r(full_name text, matriculation_number text)
  )
  select
    count(*) filter (
      where full_name is null or length(full_name) = 0 or length(full_name) > 200
        or matriculation_number is null or length(matriculation_number) = 0
        or length(matriculation_number) > 64
    ),
    count(*) - count(distinct matriculation_number)
  into v_invalid_count, v_duplicate_count
  from roster;

  if v_invalid_count > 0 then
    raise exception 'Student roster contains blank or oversized identity fields';
  end if;
  if v_duplicate_count > 0 then
    raise exception 'Student roster contains duplicate matriculation numbers';
  end if;

  if p_update_existing_names then
    with roster as (
      select
        btrim(r.full_name) as full_name,
        upper(regexp_replace(btrim(r.matriculation_number), '[[:space:]]+', '', 'g')) as matriculation_number
      from jsonb_to_recordset(p_students)
        as r(full_name text, matriculation_number text)
    ),
    changed as (
      update public.authorized_students s
      set full_name = r.full_name,
          updated_at = now()
      from roster r
      where s.matriculation_number = r.matriculation_number
        and s.full_name is distinct from r.full_name
      returning s.id
    )
    select count(*) into v_updated from changed;
  end if;

  insert into public.authorized_students (full_name, matriculation_number)
  select
    btrim(r.full_name),
    upper(regexp_replace(btrim(r.matriculation_number), '[[:space:]]+', '', 'g'))
  from jsonb_to_recordset(p_students)
    as r(full_name text, matriculation_number text)
  on conflict (matriculation_number) do nothing;
  get diagnostics v_inserted = row_count;

  insert into public.audit_logs (admin_id, action, context)
  values (
    auth.uid(),
    'student.roster_imported',
    jsonb_build_object(
      'records_received', v_received,
      'inserted', v_inserted,
      'updated', v_updated,
      'unchanged', v_received - v_inserted - v_updated
    )
  );

  return query
  select v_received, v_inserted, v_updated, v_received - v_inserted - v_updated;
end;
$$;

revoke all on function public.provision_student_auth(uuid, uuid, text, timestamptz) from public, anon;
grant execute on function public.provision_student_auth(uuid, uuid, text, timestamptz) to authenticated;

revoke all on function public.redeem_student_activation_code(text) from public, anon;
grant execute on function public.redeem_student_activation_code(text) to authenticated;

revoke all on function public.complete_student_password_setup() from public, anon;
grant execute on function public.complete_student_password_setup() to authenticated;

revoke all on function public.import_authorized_students(jsonb, boolean) from public, anon;
grant execute on function public.import_authorized_students(jsonb, boolean) to authenticated;

commit;
