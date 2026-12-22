begin;

do $migration_preflight$
begin
  if to_regclass('public.authorized_students') is null
    or to_regclass('auth.users') is null
    or to_regclass('public.student_activation_codes') is null
    or to_regclass('public.audit_logs') is null
    or to_regclass('public.elections') is null
    or to_regclass('public.positions') is null
    or to_regclass('public.candidates') is null
    or to_regclass('public.election_eligibility') is null
    or to_regclass('public.draft_ballots') is null
    or to_regclass('public.draft_selections') is null
    or to_regclass('public.voter_participation') is null
    or to_regprocedure('public.is_admin()') is null
    or to_regprocedure('public.provision_student_auth(uuid,uuid,text,timestamptz)') is null
  then
    raise exception 'Student activation and hardened election migrations must be applied before migration 305';
  end if;
end;
$migration_preflight$;

alter table public.authorized_students
  add column if not exists email_setup_required boolean not null default true;

comment on column public.authorized_students.email_setup_required is
  'True until the linked Auth user has verified a non-placeholder recovery email.';

update public.authorized_students s
set email_setup_required = false,
    updated_at = now()
from auth.users u
where u.id = s.auth_user_id
  and u.email_confirmed_at is not null
  and lower(u.email) not like '%@login.invalid';

drop policy if exists "Students read their draft ballot" on public.draft_ballots;
create policy "Students read their draft ballot"
on public.draft_ballots for select
to authenticated
using (
  student_id in (
    select id
    from public.authorized_students
    where auth_user_id = auth.uid()
      and not password_setup_required
      and not email_setup_required
  )
);

drop policy if exists "Students read and manage their own draft selections"
on public.draft_selections;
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
      and not s.email_setup_required
  )
)
with check (
  ballot_id in (
    select b.id
    from public.draft_ballots b
    join public.authorized_students s on s.id = b.student_id
    where s.auth_user_id = auth.uid()
      and not s.password_setup_required
      and not s.email_setup_required
  )
);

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

create or replace function public.enforce_student_email_setup_for_ballot()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if exists (
    select 1
    from public.authorized_students s
    where s.id = new.student_id
      and (s.password_setup_required or s.email_setup_required)
  ) then
    raise exception 'Student account setup is incomplete';
  end if;
  return new;
end;
$$;

drop trigger if exists draft_ballots_require_completed_setup on public.draft_ballots;
create trigger draft_ballots_require_completed_setup
before insert or update on public.draft_ballots
for each row execute function public.enforce_student_email_setup_for_ballot();

drop trigger if exists voter_participation_require_completed_setup on public.voter_participation;
create trigger voter_participation_require_completed_setup
before insert or update on public.voter_participation
for each row execute function public.enforce_student_email_setup_for_ballot();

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
      email_setup_required = true,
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
      and not s.email_setup_required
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

create or replace function public.complete_student_email_setup()
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_student_id uuid;
begin
  if not exists (
    select 1
    from auth.users u
    where u.id = auth.uid()
      and u.email_confirmed_at is not null
      and u.email is not null
      and lower(u.email) not like '%@login.invalid'
  ) then
    raise exception 'A verified personal email address is required';
  end if;

  update public.authorized_students
  set email_setup_required = false,
      updated_at = now()
  where auth_user_id = auth.uid()
    and email_setup_required
  returning id into v_student_id;

  if v_student_id is null then
    raise exception 'Student email setup is not pending';
  end if;
end;
$$;

revoke all on function public.enforce_student_email_setup_for_ballot() from public, anon, authenticated;
revoke all on function public.complete_student_email_setup() from public, anon;
grant execute on function public.complete_student_email_setup() to authenticated;

commit;
