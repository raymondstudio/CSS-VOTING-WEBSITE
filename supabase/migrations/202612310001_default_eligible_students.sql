begin;

do $migration_preflight$
begin
  if to_regclass('public.authorized_students') is null
    or to_regclass('public.elections') is null
    or to_regclass('public.positions') is null
    or to_regclass('public.candidates') is null
    or to_regclass('public.election_eligibility') is null
    or to_regclass('public.draft_ballots') is null
    or to_regclass('public.draft_selections') is null
    or to_regclass('public.voter_participation') is null
    or to_regclass('public.anonymous_ballots') is null
    or to_regclass('public.anonymous_selections') is null
    or to_regclass('public.result_corrections') is null
    or to_regprocedure('public.has_admin_permission(text)') is null
    or to_regprocedure('public.is_super_admin()') is null
  then
    raise exception 'Base migrations through 202612290001 must be applied before 202612310001';
  end if;
end;
$migration_preflight$;

-- =============================================================================
-- DEFAULT-ELIGIBLE STUDENT MODEL (FORWARD-ONLY, NON-DESTRUCTIVE)
-- =============================================================================
-- Business rules:
--   1. Every student in public.authorized_students with eligible = true and
--      account_status = 'verified' is eligible for elections by default.
--   2. A missing row in public.election_eligibility means eligible = true.
--   3. Only an explicit row with election_eligibility.eligible = false revokes
--      eligibility for that specific election. All existing exclusions are
--      preserved untouched.
--   4. Suspended/disabled accounts and incomplete password/email setup remain
--      strictly blocked from voting.
--   5. Eligibility is independent of election status (upcoming vs open).
-- =============================================================================

-- 1. Student vote status RPC: missing election_eligibility row defaults to TRUE.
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
      and coalesce(ee.eligible, true),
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

-- 2. Draft ballot creation: allow default-eligible students, enforce email setup
--    and election visibility, and still reject explicit exclusions (eligible = false).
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
  if v_student.password_setup_required or v_student.email_setup_required then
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
     or not v_election.is_visible
     or now() < v_election.starts_at or now() >= v_election.ends_at then
    raise exception 'Election is not accepting draft ballots';
  end if;

  if exists (
    select 1 from public.election_eligibility ee
    where ee.election_id = p_election_id
      and ee.student_id = v_student.id
      and not ee.eligible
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

-- 3. Draft selection validation trigger: reject only explicit exclusions.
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

  if exists (
    select 1 from public.election_eligibility ee
    where ee.election_id = new.election_id
      and ee.student_id = v_student.id
      and not ee.eligible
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

-- 4. Atomic ballot finalization: reject only explicit exclusions while preserving
--    account restrictions, one-vote participation, and anonymous ballots.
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

  if exists (
    select 1 from public.election_eligibility ee
    where ee.election_id = p_election_id
      and ee.student_id = v_student.id
      and not ee.eligible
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

-- 5. Admin election eligibility override: allow authorized admins to explicitly
--    revoke (false) or restore (true) eligibility during draft, upcoming, open,
--    or paused elections. Audited automatically.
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
  if not public.has_admin_permission('manage_students')
     and not public.has_admin_permission('manage_elections') then
    raise exception 'You do not have permission to change election eligibility';
  end if;
  if p_election_id is null or p_student_id is null or p_eligible is null then
    raise exception 'Election, student, and eligibility status are required';
  end if;

  select status into v_status
  from public.elections
  where id = p_election_id
  for update;
  if v_status is null or v_status not in ('draft', 'upcoming', 'open', 'paused') then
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

-- 6. Admin election stats: match default-eligible student count exactly.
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
      (select count(*)::bigint
        from public.authorized_students s
        left join public.election_eligibility ee
          on ee.election_id = e.id and ee.student_id = s.id
        where s.eligible
          and s.account_status = 'verified'
          and coalesce(ee.eligible, true)) as eligible_voters,
      (select count(*)::bigint from public.voter_participation vp
        where vp.election_id = e.id) as finalized_ballots,
      (select count(*)::bigint from public.draft_ballots db
        where db.election_id = e.id) as draft_ballots
  ) stats
  where e.id = p_election_id;
end;
$$;

-- 7. Published turnout: match default-eligible denominator formula.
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
  with eligible_counts as (
    select
      e.id,
      (select count(*)::bigint
        from public.authorized_students s
        left join public.election_eligibility ee
          on ee.election_id = e.id and ee.student_id = s.id
        where s.eligible
          and s.account_status = 'verified'
          and coalesce(ee.eligible, true)) as eligible_voters,
      (select count(*)::bigint
        from public.anonymous_ballots b
        where b.election_id = e.id) as finalized_ballots
    from public.elections e
    where e.id = p_election_id
      and e.status = 'results_published'
      and e.results_visible
      and e.is_visible
  )
  select
    eligible_voters,
    finalized_ballots,
    case
      when eligible_voters = 0 then 0::numeric
      else round(finalized_ballots::numeric * 100 / eligible_voters, 2)
    end
  from eligible_counts;
$$;

-- 8. Result correction upper-bound checks: match default-eligible voter count.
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
  from public.authorized_students s
  left join public.election_eligibility ee
    on ee.election_id = p_election_id and ee.student_id = s.id
  where s.eligible
    and s.account_status = 'verified'
    and coalesce(ee.eligible, true);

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
    from public.authorized_students s
    left join public.election_eligibility ee
      on ee.election_id = v_corr.election_id and ee.student_id = s.id
    where s.eligible
      and s.account_status = 'verified'
      and coalesce(ee.eligible, true);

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

-- Re-assert explicit execution grants on every updated function.
revoke all on function public.get_student_vote_status(uuid) from public, anon;
grant execute on function public.get_student_vote_status(uuid) to authenticated;

revoke all on function public.get_or_create_draft_ballot(uuid) from public, anon;
grant execute on function public.get_or_create_draft_ballot(uuid) to authenticated;

revoke all on function public.validate_draft_selection() from public, anon, authenticated;

revoke all on function public.finalize_ballot(uuid) from public, anon;
grant execute on function public.finalize_ballot(uuid) to authenticated;

revoke all on function public.set_election_eligibility(uuid, uuid, boolean) from public, anon;
grant execute on function public.set_election_eligibility(uuid, uuid, boolean) to authenticated;

revoke all on function public.get_admin_election_stats(uuid) from public, anon;
grant execute on function public.get_admin_election_stats(uuid) to authenticated;

revoke all on function public.get_published_turnout(uuid) from public;
grant execute on function public.get_published_turnout(uuid) to anon, authenticated;

revoke all on function public.request_result_correction(uuid, uuid, uuid, integer, text, text) from public, anon;
grant execute on function public.request_result_correction(uuid, uuid, uuid, integer, text, text) to authenticated;

revoke all on function public.review_result_correction(uuid, text, text) from public, anon;
grant execute on function public.review_result_correction(uuid, text, text) to authenticated;

commit;
