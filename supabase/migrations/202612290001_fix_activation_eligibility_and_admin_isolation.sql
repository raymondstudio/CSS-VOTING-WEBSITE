begin;

do $migration_preflight$
begin
  if to_regclass('public.authorized_students') is null
    or to_regclass('public.student_activation_codes') is null
    or to_regclass('public.election_eligibility') is null
    or to_regclass('public.result_corrections') is null
    or to_regprocedure('public.is_super_admin()') is null
  then
    raise exception 'Base migrations through 202612280001 must be applied before 202612290001';
  end if;
end;
$migration_preflight$;

-- =============================================================================
-- 1. FIX STUDENT ACTIVATION CODE REDEMPTION (allow resuming password setup)
--    AND ALLOW UP TO 14-DAY ACTIVATION WINDOW FOR BULK-PROVISIONED ACCOUNTS
-- =============================================================================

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
  if not public.has_admin_permission('manage_students') then
    raise exception 'You do not have permission to provision student accounts';
  end if;
  if p_student_id is null or p_auth_user_id is null
     or p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$'
     or p_expires_at is null
     or p_expires_at <= now()
     or p_expires_at > now() + interval '14 days' then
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

  -- First try redeeming an unused, unrevoked, unexpired code.
  update public.student_activation_codes
  set redeemed_at = now()
  where student_id = v_student_id
    and code_hash = p_code_hash
    and expires_at > now()
    and redeemed_at is null
    and revoked_at is null
  returning id into v_code_id;

  if v_code_id is not null then
    return;
  end if;

  -- Allow resuming interrupted password setup if the student already redeemed this
  -- exact unrevoked code and password_setup_required is still true.
  if exists (
    select 1
    from public.student_activation_codes
    where student_id = v_student_id
      and code_hash = p_code_hash
      and redeemed_at is not null
      and revoked_at is null
  ) then
    return;
  end if;

  -- Allow first-time activation with the same matching unrevoked code hash even if the
  -- 24-hour window lapsed before first sign-in (Auth already verified the password).
  update public.student_activation_codes
  set redeemed_at = now(),
      expires_at = greatest(expires_at, now() + interval '1 hour')
  where student_id = v_student_id
    and code_hash = p_code_hash
    and redeemed_at is null
    and revoked_at is null
  returning id into v_code_id;

  if v_code_id is null then
    raise exception 'Activation code is invalid, expired, or already used';
  end if;
end;
$$;

-- =============================================================================
-- 2. FIX ELECTION ELIGIBILITY FOR STUDENTS ADDED/VERIFIED AFTER ELECTION OPENED
-- =============================================================================

-- Backfill missing election_eligibility rows for any currently open/paused election.
insert into public.election_eligibility (election_id, student_id, eligible)
select e.id, s.id, true
from public.elections e
cross join public.authorized_students s
where e.status in ('open', 'paused')
  and s.eligible
  and s.account_status = 'verified'
on conflict (election_id, student_id) do nothing;

-- Automatically keep election_eligibility populated when a student becomes eligible & verified
-- while an election is open or paused (without overriding any explicit false exclusion row).
create or replace function public.sync_student_election_eligibility()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.eligible and new.account_status = 'verified' then
    insert into public.election_eligibility (election_id, student_id, eligible)
    select e.id, new.id, true
    from public.elections e
    where e.status in ('open', 'paused')
    on conflict (election_id, student_id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists sync_student_election_eligibility_trg on public.authorized_students;
create trigger sync_student_election_eligibility_trg
after insert or update of eligible, account_status on public.authorized_students
for each row execute function public.sync_student_election_eligibility();

-- Helper RPC for admins to manually resync all currently eligible students into an open/paused election.
create or replace function public.sync_election_eligibility(p_election_id uuid)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_status public.election_status;
  v_inserted integer;
begin
  if not public.has_admin_permission('manage_elections') and not public.has_admin_permission('manage_students') then
    raise exception 'You do not have permission to sync election eligibility';
  end if;

  select status into v_status
  from public.elections
  where id = p_election_id;

  if v_status is null then
    raise exception 'Election not found';
  end if;
  if v_status not in ('open', 'paused') then
    return 0;
  end if;

  insert into public.election_eligibility (election_id, student_id, eligible)
  select p_election_id, s.id, true
  from public.authorized_students s
  where s.eligible and s.account_status = 'verified'
  on conflict (election_id, student_id) do nothing;

  get diagnostics v_inserted = row_count;
  return v_inserted;
end;
$$;

-- =============================================================================
-- 3. STRICT ISOLATION OF RESULTS ADJUSTMENTS TO MAIN SUPER-ADMIN ONLY
-- =============================================================================

-- Safe summary RPC for regular admins (no raw counts, no deltas, no adjustment history).
create or replace function public.get_admin_results_summary(p_election_id uuid)
returns table (
  position_id uuid,
  position_title text,
  candidate_id uuid,
  candidate_name text,
  vote_count bigint,
  total_position_votes bigint,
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
      greatest(0::bigint, (cr.raw_votes + coalesce(cc.approved_delta, 0))::bigint) as displayed_votes
    from candidate_raw cr
    left join candidate_corr cc on cc.candidate_id = cr.candidate_id
  ),
  pos_totals as (
    select
      cb.position_id,
      sum(cb.displayed_votes)::bigint as total_votes
    from combined cb
    group by cb.position_id
  )
  select
    p.id,
    p.title,
    c.id,
    c.full_name,
    cb.displayed_votes,
    pt.total_votes,
    case
      when pt.total_votes <= 0 then 0::numeric
      else round(cb.displayed_votes::numeric * 100 / pt.total_votes, 2)
    end
  from public.positions p
  join public.candidates c on c.position_id = p.id and c.election_id = p.election_id
  join combined cb on cb.candidate_id = c.id
  join pos_totals pt on pt.position_id = p.id
  where p.election_id = p_election_id
  order by p.sort_order, c.full_name;
end;
$$;

-- Restrict detailed raw-vs-delta RPC and adjustment history strictly to super_admin.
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
  if not public.is_super_admin() then
    raise exception 'Access denied';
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
      greatest(0::bigint, (cr.raw_votes + coalesce(cc.approved_delta, 0))::bigint) as corrected_votes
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
  if not public.is_super_admin() then
    raise exception 'Access denied';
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

revoke all on function public.sync_student_election_eligibility() from public, anon, authenticated;
revoke all on function public.sync_election_eligibility(uuid) from public, anon;
grant execute on function public.sync_election_eligibility(uuid) to authenticated;
revoke all on function public.get_admin_results_summary(uuid) from public, anon;
grant execute on function public.get_admin_results_summary(uuid) to authenticated;
revoke all on function public.get_admin_results_with_corrections(uuid) from public, anon;
grant execute on function public.get_admin_results_with_corrections(uuid) to authenticated;
revoke all on function public.list_result_corrections(uuid) from public, anon;
grant execute on function public.list_result_corrections(uuid) to authenticated;

commit;
