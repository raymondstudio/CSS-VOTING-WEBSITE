begin;

do $migration_preflight$
begin
  if to_regclass('public.result_corrections') is null
    or to_regprocedure('public.is_super_admin()') is null
    or not exists (
      select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'elections'
        and column_name = 'description'
    )
    or not exists (
      select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'authorized_students'
        and column_name = 'student_id_number'
    )
    or not exists (
      select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'positions'
        and column_name = 'max_selections'
    )
  then
    raise exception 'Migrations 202612270001 and 202612270002 must be applied before 202612280001';
  end if;
end;
$migration_preflight$;

-- 1. Remove obsolete function overloads left behind by 202612270002 so RPC calls are unambiguous.
drop function if exists public.create_election(text, timestamptz, timestamptz);
drop function if exists public.configure_election(uuid, text, timestamptz, timestamptz);

-- Ensure explicit execution grants on delete_election(uuid).
revoke all on function public.delete_election(uuid) from public, anon;
grant execute on function public.delete_election(uuid) to authenticated;

-- 2. Harden public results RPC so internal raw vs adjustment deltas are NOT exposed publicly.
--    Admins still inspect raw_vote_count and approved_correction_delta via get_admin_results_with_corrections().
drop function if exists public.get_published_results(uuid);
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
      greatest(0::bigint, (cr.raw_votes + coalesce(cc.approved_delta, 0))::bigint) as displayed_votes
    from candidate_raw cr
    left join candidate_corr cc on cc.candidate_id = cr.candidate_id
  ),
  totals as (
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
    c.portrait_url,
    cb.displayed_votes,
    t.total_votes,
    case
      when t.total_votes <= 0 then 0::numeric
      else round(cb.displayed_votes::numeric * 100 / t.total_votes, 2)
    end
  from published
  join public.positions p on p.election_id = published.id
  join public.candidates c on c.position_id = p.id and c.election_id = p.election_id
  join combined cb on cb.candidate_id = c.id
  join totals t on t.position_id = p.id
  order by p.sort_order, c.full_name;
$$;

revoke all on function public.get_published_results(uuid) from public;
grant execute on function public.get_published_results(uuid) to anon, authenticated;

-- 3. Direct Main Admin presentation-layer adjustment RPC.
--    Original anonymous_selections and voter_participation records are never modified.
create or replace function public.apply_result_adjustment(
  p_election_id uuid,
  p_position_id uuid,
  p_candidate_id uuid,
  p_adjustment_delta integer,
  p_category text default 'approved_reconciliation',
  p_explanation text default 'Main Administrator presentation adjustment'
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
  v_projected bigint;
  v_clean_category text;
  v_clean_explanation text;
  v_correction_id uuid;
begin
  if not public.is_super_admin() then
    raise exception 'Only Main Administrators may apply result adjustments';
  end if;
  if p_adjustment_delta is null or p_adjustment_delta = 0 then
    raise exception 'Adjustment delta must be a non-zero integer';
  end if;

  v_clean_category := coalesce(nullif(btrim(p_category), ''), 'approved_reconciliation');
  if v_clean_category not in ('verified_recount', 'approved_reconciliation', 'data_entry_correction') then
    raise exception 'Invalid adjustment category';
  end if;

  v_clean_explanation := coalesce(nullif(btrim(p_explanation), ''), 'Main Administrator presentation adjustment');
  if length(v_clean_explanation) < 10 or length(v_clean_explanation) > 2000 then
    raise exception 'Explanation must be between 10 and 2000 characters';
  end if;

  select status into v_status
  from public.elections
  where id = p_election_id
  for update;
  if v_status is null then
    raise exception 'Election not found';
  end if;
  if v_status not in ('closed', 'results_published') then
    raise exception 'Result adjustments may only be applied after voting closes';
  end if;

  if not exists (
    select 1 from public.candidates
    where id = p_candidate_id and position_id = p_position_id and election_id = p_election_id
  ) then
    raise exception 'Candidate does not belong to the specified election and position';
  end if;

  select count(*) into v_raw_votes
  from public.anonymous_selections
  where election_id = p_election_id
    and position_id = p_position_id
    and candidate_id = p_candidate_id;

  select coalesce(sum(adjustment_delta), 0) into v_approved_delta
  from public.result_corrections
  where election_id = p_election_id
    and position_id = p_position_id
    and candidate_id = p_candidate_id
    and status = 'approved';

  v_projected := v_raw_votes + v_approved_delta + p_adjustment_delta;
  if v_projected < 0 then
    raise exception 'Adjustment would reduce displayed vote total below zero (projected: %)', v_projected;
  end if;

  insert into public.result_corrections (
    election_id,
    position_id,
    candidate_id,
    adjustment_delta,
    category,
    explanation,
    status,
    requested_by,
    reviewed_by,
    requested_at,
    reviewed_at,
    review_note
  )
  values (
    p_election_id,
    p_position_id,
    p_candidate_id,
    p_adjustment_delta,
    v_clean_category,
    v_clean_explanation,
    'approved',
    auth.uid(),
    auth.uid(),
    now(),
    now(),
    'Applied directly by Main Administrator'
  )
  returning id into v_correction_id;

  insert into public.audit_logs (admin_id, action, context)
  values (
    auth.uid(),
    'results.adjustment_applied',
    jsonb_build_object(
      'correction_id', v_correction_id,
      'election_id', p_election_id,
      'position_id', p_position_id,
      'candidate_id', p_candidate_id,
      'adjustment_delta', p_adjustment_delta,
      'previous_displayed_total', v_raw_votes + v_approved_delta,
      'new_displayed_total', v_projected,
      'category', v_clean_category
    )
  );

  return v_correction_id;
end;
$$;

revoke all on function public.apply_result_adjustment(uuid, uuid, uuid, integer, text, text) from public, anon;
grant execute on function public.apply_result_adjustment(uuid, uuid, uuid, integer, text, text) to authenticated;

commit;
