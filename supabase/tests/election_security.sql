begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select extensions.no_plan();

insert into auth.users (id, aud, role, email, encrypted_password, created_at, updated_at)
values
  ('10000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'no-record@test.invalid', '', now(), now()),
  ('10000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'ineligible@test.invalid', '', now(), now()),
  ('10000000-0000-0000-0000-000000000003', 'authenticated', 'authenticated', 'eligible@test.invalid', '', now(), now()),
  ('10000000-0000-0000-0000-000000000004', 'authenticated', 'authenticated', 'incomplete@test.invalid', '', now(), now()),
  ('10000000-0000-0000-0000-000000000006', 'authenticated', 'authenticated', 'suspended@test.invalid', '', now(), now()),
  ('10000000-0000-0000-0000-000000000007', 'authenticated', 'authenticated', 'activation@test.invalid', '', now(), now()),
  ('10000000-0000-0000-0000-000000000008', 'authenticated', 'authenticated', 'email-pending@test.invalid', '', now(), now()),
  ('10000000-0000-0000-0000-000000000005', 'authenticated', 'authenticated', 'admin@test.invalid', '', now(), now());

insert into public.authorized_students
  (id, auth_user_id, matriculation_number, full_name, eligible, account_status, password_setup_required, email_setup_required)
values
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', 'TEST/002', 'Ineligible Student', false, 'verified', false, false),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003', 'TEST/003', 'Eligible Student', true, 'verified', false, false),
  ('20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000004', 'TEST/004', 'Incomplete Student', true, 'verified', false, false),
  ('20000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006', 'TEST/006', 'Suspended Student', true, 'suspended', false, false),
  ('20000000-0000-0000-0000-000000000007', null, 'TEST/007', 'Activation Student', true, 'verified', true, true),
  ('20000000-0000-0000-0000-000000000008', '10000000-0000-0000-0000-000000000008', 'TEST/008', 'Email Pending Student', true, 'verified', false, true);

insert into public.admin_roles (user_id, role)
values ('10000000-0000-0000-0000-000000000005', 'admin');

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);

insert into public.elections (id, title, status, starts_at, ends_at, resume_at, results_visible)
values
  ('30000000-0000-0000-0000-000000000001', 'Open election', 'upcoming', now() - interval '1 hour', now() + interval '1 hour', null, false),
  ('30000000-0000-0000-0000-000000000002', 'Other election', 'upcoming', now() - interval '1 hour', now() + interval '1 hour', null, false),
  ('30000000-0000-0000-0000-000000000003', 'Paused election', 'upcoming', now() - interval '1 hour', now() + interval '1 hour', null, false),
  ('30000000-0000-0000-0000-000000000004', 'Closed election', 'upcoming', now() - interval '2 hour', now() + interval '1 hour', null, false),
  ('30000000-0000-0000-0000-000000000005', 'Published election', 'upcoming', now() - interval '2 hour', now() + interval '1 hour', null, false);

insert into public.election_eligibility (election_id, student_id)
select e.id, s.id
from public.elections e
cross join public.authorized_students s
where s.id in (
  '20000000-0000-0000-0000-000000000003',
  '20000000-0000-0000-0000-000000000004',
  '20000000-0000-0000-0000-000000000008'
);

insert into public.positions (id, election_id, title, sort_order, active)
values
  ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'President', 1, true),
  ('40000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001', 'Secretary', 2, true),
  ('40000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000002', 'Other President', 1, true),
  ('40000000-0000-0000-0000-000000000004', '30000000-0000-0000-0000-000000000001', 'Inactive position', 3, false),
  ('40000000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000005', 'Published position', 1, true),
  ('40000000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000003', 'Paused position', 1, true),
  ('40000000-0000-0000-0000-000000000007', '30000000-0000-0000-0000-000000000004', 'Closed position', 1, true);

insert into public.candidates (id, election_id, position_id, full_name, active, disqualified)
values
  ('50000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'Candidate One', true, false),
  ('50000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'Candidate Two', true, false),
  ('50000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000002', 'Candidate Secretary', true, false),
  ('50000000-0000-0000-0000-000000000004', '30000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000003', 'Cross-election Candidate', true, false),
  ('50000000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'Disqualified Candidate', true, true),
  ('50000000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000005', '40000000-0000-0000-0000-000000000005', 'Published Candidate', true, false),
  ('50000000-0000-0000-0000-000000000007', '30000000-0000-0000-0000-000000000003', '40000000-0000-0000-0000-000000000006', 'Paused Candidate', true, false),
  ('50000000-0000-0000-0000-000000000008', '30000000-0000-0000-0000-000000000004', '40000000-0000-0000-0000-000000000007', 'Closed Candidate', true, false),
  ('50000000-0000-0000-0000-000000000009', '30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'Inactive Candidate', false, false);

select public.transition_election('30000000-0000-0000-0000-000000000001', 'open');
select public.transition_election('30000000-0000-0000-0000-000000000002', 'open');
select public.transition_election('30000000-0000-0000-0000-000000000003', 'open');
select public.transition_election('30000000-0000-0000-0000-000000000003', 'paused', now() + interval '10 minutes');
update public.elections
set resume_at = now() - interval '1 minute'
where id = '30000000-0000-0000-0000-000000000003';
select public.transition_election('30000000-0000-0000-0000-000000000004', 'open');
select public.transition_election('30000000-0000-0000-0000-000000000004', 'closed');
select public.transition_election('30000000-0000-0000-0000-000000000005', 'open');
select public.transition_election('30000000-0000-0000-0000-000000000005', 'closed');
select public.transition_election('30000000-0000-0000-0000-000000000005', 'results_published');

set local role authenticated;

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select extensions.throws_ok(
  $$select public.get_or_create_draft_ballot('30000000-0000-0000-0000-000000000001')$$,
  'P0001',
  'Authenticated user is not linked to an authorized student',
  'Reject users without an authorized student record'
);

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select extensions.throws_ok(
  $$select public.get_or_create_draft_ballot('30000000-0000-0000-0000-000000000001')$$,
  'P0001',
  'Student is not eligible to vote',
  'Reject ineligible students'
);

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select extensions.throws_ok(
  $$select public.get_or_create_draft_ballot('30000000-0000-0000-0000-000000000001')$$,
  'P0001',
  'Student is not eligible to vote',
  'Reject a suspended account even if its eligibility flag is true'
);

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select extensions.throws_ok(
  $$select * from public.import_authorized_students('[{"full_name":"Unauthorized","matriculation_number":"TEST/999"}]'::jsonb, false)$$,
  'P0001',
  'Only administrators may import student records',
  'Ordinary students cannot import authorized records'
);
select extensions.throws_ok(
  $$select public.provision_student_auth(
    '20000000-0000-0000-0000-000000000007',
    '10000000-0000-0000-0000-000000000007',
    repeat('a', 64),
    now() + interval '1 day'
  )$$,
  'P0001',
  'Only administrators may provision student accounts',
  'Ordinary students cannot provision accounts'
);
select public.get_or_create_draft_ballot('30000000-0000-0000-0000-000000000001') as voter_ballot \gset
select is(
  (select eligible from public.get_student_vote_status('30000000-0000-0000-0000-000000000001')),
  true,
  'Students can query only their own eligibility and submission state'
);
select is(
  public.get_or_create_draft_ballot('30000000-0000-0000-0000-000000000001'),
  :'voter_ballot'::uuid,
  'Return the same unsubmitted draft for its student'
);
insert into public.draft_selections (ballot_id, election_id, position_id, candidate_id)
values
  (:'voter_ballot', '30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001'),
  (:'voter_ballot', '30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-000000000003');
select lives_ok(
  $$select public.finalize_ballot('30000000-0000-0000-0000-000000000001')$$,
  'Finalize a complete valid ballot'
);
select throws_ok(
  $$select public.finalize_ballot('30000000-0000-0000-0000-000000000001')$$,
  'P0001',
  'Ballot has already been submitted',
  'Reject a duplicate final submission'
);
select is(
  (select count(*)::bigint from public.draft_ballots where election_id = '30000000-0000-0000-0000-000000000001'),
  0::bigint,
  'Successful finalization removes the identity-linked draft'
);

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000004', true);
select is(
  (select count(*)::bigint from public.draft_ballots where id = :'voter_ballot'),
  0::bigint,
  'A student cannot read another student draft ballot'
);
select extensions.throws_ok(
  format(
    'insert into public.draft_selections (ballot_id, election_id, position_id, candidate_id) values (%L, %L, %L, %L)',
    :'voter_ballot',
    '30000000-0000-0000-0000-000000000001',
    '40000000-0000-0000-0000-000000000001',
    '50000000-0000-0000-0000-000000000002'
  ),
  '42501',
  'new row violates row-level security policy for table "draft_selections"',
  'A student cannot change another student draft ballot'
);
select public.get_or_create_draft_ballot('30000000-0000-0000-0000-000000000001') as incomplete_ballot \gset
insert into public.draft_selections (ballot_id, election_id, position_id, candidate_id)
values (:'incomplete_ballot', '30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000002');
select throws_ok(
  $$select public.finalize_ballot('30000000-0000-0000-0000-000000000001')$$,
  'P0001',
  'A valid selection is required for every active position',
  'Reject an incomplete ballot'
);
reset role;
select is(
  (select count(*)::bigint from public.voter_participation
   where election_id = '30000000-0000-0000-0000-000000000001'
     and student_id = '20000000-0000-0000-0000-000000000004'),
  0::bigint,
  'Failed finalization leaves no participation record'
);
set local role authenticated;
select throws_ok(
  format(
    'insert into public.draft_selections (ballot_id, election_id, position_id, candidate_id) values (%L, %L, %L, %L)',
    :'incomplete_ballot',
    '30000000-0000-0000-0000-000000000001',
    '40000000-0000-0000-0000-000000000001',
    '50000000-0000-0000-0000-000000000004'
  ),
  'P0001',
  'Candidate is inactive, disqualified, or belongs to another position',
  'Reject a cross-election candidate'
);
select throws_ok(
  format(
    'insert into public.draft_selections (ballot_id, election_id, position_id, candidate_id) values (%L, %L, %L, %L)',
    :'incomplete_ballot',
    '30000000-0000-0000-0000-000000000001',
    '40000000-0000-0000-0000-000000000001',
    '50000000-0000-0000-0000-000000000005'
  ),
  'P0001',
  'Candidate is inactive, disqualified, or belongs to another position',
  'Reject a disqualified candidate'
);
select throws_ok(
  format(
    'insert into public.draft_selections (ballot_id, election_id, position_id, candidate_id) values (%L, %L, %L, %L)',
    :'incomplete_ballot',
    '30000000-0000-0000-0000-000000000001',
    '40000000-0000-0000-0000-000000000001',
    '50000000-0000-0000-0000-000000000003'
  ),
  'P0001',
  'Candidate is inactive, disqualified, or belongs to another position',
  'Reject a candidate assigned to a different position in the same election'
);
select throws_ok(
  format(
    'insert into public.draft_selections (ballot_id, election_id, position_id, candidate_id) values (%L, %L, %L, %L)',
    :'incomplete_ballot',
    '30000000-0000-0000-0000-000000000001',
    '40000000-0000-0000-0000-000000000001',
    '50000000-0000-0000-0000-000000000009'
  ),
  'P0001',
  'Candidate is inactive, disqualified, or belongs to another position',
  'Reject an inactive candidate'
);
select throws_ok(
  format(
    'insert into public.draft_selections (ballot_id, election_id, position_id, candidate_id) values (%L, %L, %L, %L)',
    :'incomplete_ballot',
    '30000000-0000-0000-0000-000000000001',
    '40000000-0000-0000-0000-000000000004',
    '50000000-0000-0000-0000-000000000001'
  ),
  'P0001',
  'Position is inactive or belongs to another election',
  'Reject an inactive position'
);

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select is(public.is_admin(), false, 'Ordinary students are not administrators');
select throws_ok(
  $$select public.get_or_create_draft_ballot('30000000-0000-0000-0000-000000000003')$$,
  'P0001',
  'Election is not accepting draft ballots',
  'Do not create a ballot while voting is paused'
);
select throws_ok(
  $$select public.get_or_create_draft_ballot('30000000-0000-0000-0000-000000000004')$$,
  'P0001',
  'Election is not accepting draft ballots',
  'Do not create a ballot after voting is closed'
);
select ok(
  not has_table_privilege('authenticated', 'public.anonymous_selections', 'select'),
  'Authenticated users cannot query anonymous ballot choices directly'
);
select ok(
  not has_table_privilege('authenticated', 'public.voter_participation', 'select'),
  'Authenticated users cannot query identity-linked turnout records directly'
);
select ok(
  not has_table_privilege('authenticated', 'public.admin_roles', 'insert'),
  'Authenticated users cannot grant themselves an administrator role'
);
select ok(
  not has_table_privilege('authenticated', 'public.candidates', 'delete'),
  'Authenticated users cannot delete candidate history'
);
select ok(
  not has_table_privilege('authenticated', 'public.authorized_students', 'update'),
  'Authenticated users cannot modify verified student identity or eligibility'
);
select ok(
  not has_table_privilege('authenticated', 'public.elections', 'update'),
  'Authenticated users cannot bypass audited election state transitions'
);
select ok(
  not has_function_privilege('anon', 'public.finalize_ballot(uuid)', 'execute'),
  'Anonymous users cannot execute ballot finalization'
);
select is(
  (select count(*)::bigint from public.get_published_results('30000000-0000-0000-0000-000000000004')),
  0::bigint,
  'Do not expose unpublished results'
);
reset role;
set local role anon;
select is(
  (select count(*)::bigint from public.get_published_results('30000000-0000-0000-0000-000000000005')),
  1::bigint,
  'Anonymous visitors can read results only after publication'
);
select is(
  (select count(*)::bigint from public.get_published_results('30000000-0000-0000-0000-000000000004')),
  0::bigint,
  'Anonymous visitors cannot read results before publication'
);
reset role;
set local role authenticated;

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select throws_ok(
  $$select public.transition_election('30000000-0000-0000-0000-000000000004', 'results_published')$$,
  'P0001',
  'Only administrators may change election state',
  'Reject election administration by an ordinary student'
);
select throws_ok(
  $$select public.set_results_visibility('30000000-0000-0000-0000-000000000004', true)$$,
  'P0001',
  'Only administrators may change result visibility',
  'Reject result publication changes by an ordinary student'
);
select throws_ok(
  $$select public.set_student_access('20000000-0000-0000-0000-000000000003', false, 'suspended')$$,
  'P0001',
  'Only administrators may change student access',
  'Reject student access changes by an ordinary student'
);
select throws_ok(
  $$select public.create_election('Unauthorized election', now() + interval '1 day', now() + interval '2 days')$$,
  'P0001',
  'Only administrators may create elections',
  'Reject election creation by an ordinary student'
);

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select lives_ok(
  $$select public.transition_election('30000000-0000-0000-0000-000000000003', 'open')$$,
  'An administrator manually resumes a paused election'
);
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select public.get_or_create_draft_ballot('30000000-0000-0000-0000-000000000003') as paused_ballot \gset
insert into public.draft_selections (ballot_id, election_id, position_id, candidate_id)
values (:'paused_ballot', '30000000-0000-0000-0000-000000000003', '40000000-0000-0000-0000-000000000006', '50000000-0000-0000-0000-000000000007');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select lives_ok(
  $$select public.transition_election('30000000-0000-0000-0000-000000000003', 'paused', now() + interval '10 minutes')$$,
  'An administrator can pause an open election'
);
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select throws_ok(
  $$select public.finalize_ballot('30000000-0000-0000-0000-000000000003')$$,
  'P0001',
  'Election is not accepting finalized ballots',
  'Pause blocks finalization while preserving the draft'
);
select is(
  (select count(*)::bigint from public.draft_selections where ballot_id = :'paused_ballot'),
  1::bigint,
  'Pausing voting preserves saved draft selections'
);
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select lives_ok(
  $$select public.transition_election('30000000-0000-0000-0000-000000000003', 'open')$$,
  'Only an administrator can resume voting'
);
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select lives_ok(
  $$select public.finalize_ballot('30000000-0000-0000-0000-000000000003')$$,
  'A saved draft can be submitted after manual resumption'
);
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select lives_ok(
  $$select public.transition_election('30000000-0000-0000-0000-000000000004', 'results_published')$$,
  'Allow an administrator to publish a closed election'
);
select lives_ok(
  $$select public.transition_election('30000000-0000-0000-0000-000000000001', 'closed')$$,
  'Allow an administrator to close voting'
);
select lives_ok(
  $$select public.transition_election('30000000-0000-0000-0000-000000000001', 'results_published')$$,
  'Allow publication only after closing the election'
);
select is(
  (select count(*)::bigint from public.get_published_results('30000000-0000-0000-0000-000000000005')),
  1::bigint,
  'Published results include all candidate rows'
);
select is(
  (select max(vote_percentage) from public.get_published_results('30000000-0000-0000-0000-000000000005')),
  0::numeric,
  'Zero-vote candidates safely report zero percent'
);
select is(
  (select max(vote_count) from public.get_published_results('30000000-0000-0000-0000-000000000001')),
  1::bigint,
  'Candidate vote counts use finalized ballot selections'
);
select is(
  (select max(total_position_votes) from public.get_published_results('30000000-0000-0000-0000-000000000001')),
  1::bigint,
  'Position totals count finalized ballots'
);
select is(
  (select max(vote_percentage) from public.get_published_results('30000000-0000-0000-0000-000000000001')),
  100::numeric,
  'Candidate percentage uses total votes for that position'
);
select is(
  (select finalized_ballots from public.get_published_turnout('30000000-0000-0000-0000-000000000001')),
  1::bigint,
  'Turnout counts finalized ballots without exposing selections'
);
select lives_ok(
  $$select public.set_results_visibility('30000000-0000-0000-0000-000000000001', false)$$,
  'An administrator can hide published results'
);
select is(
  (select count(*)::bigint from public.get_published_results('30000000-0000-0000-0000-000000000001')),
  0::bigint,
  'Hidden results are not returned by the publication function'
);
select lives_ok(
  $$select public.set_results_visibility('30000000-0000-0000-0000-000000000001', true)$$,
  'An administrator can restore published result visibility'
);
select throws_ok(
  $$select public.transition_election('30000000-0000-0000-0000-000000000004', 'open')$$,
  'P0001',
  'Invalid election state transition: results_published -> open',
  'Reject invalid election state transitions'
);
select is(
  (select turnout_percentage from public.get_admin_election_stats('30000000-0000-0000-0000-000000000001')),
  33.33::numeric,
  'Administrator turnout uses finalized ballots over the election eligibility snapshot'
);
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select extensions.throws_ok(
  $$select * from public.get_admin_election_stats('30000000-0000-0000-0000-000000000001')$$,
  'P0001',
  'Only administrators may view election operations',
  'Ordinary students cannot access administrator turnout reports'
);
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);

select lives_ok(
  $$select public.create_election('Administrator-created election', now() + interval '1 day', now() + interval '2 days')$$,
  'An administrator can create a configured election'
);

select lives_ok(
  $$select * from public.import_authorized_students(
    '[{"full_name":"Imported Student","matriculation_number":"NEW/001"},
      {"full_name":"Eligible Student Changed","matriculation_number":"TEST/003"}]'::jsonb,
    false
  )$$,
  'Administrators can import a validated roster in one transaction'
);
select is(
  (select full_name from public.authorized_students where matriculation_number = 'TEST/003'),
  'Eligible Student',
  'Roster import preserves existing names unless updates are explicitly enabled'
);
select lives_ok(
  $$select * from public.import_authorized_students(
    '[{"full_name":"Eligible Student Updated","matriculation_number":"TEST/003"}]'::jsonb,
    true
  )$$,
  'Administrators may explicitly update existing roster names'
);
select is(
  (select full_name from public.authorized_students where matriculation_number = 'TEST/003'),
  'Eligible Student Updated',
  'Explicit roster name updates are applied'
);
select extensions.throws_ok(
  $$select * from public.import_authorized_students(
    '[{"full_name":"First","matriculation_number":"DUP 001"},
      {"full_name":"Second","matriculation_number":"DUP001"}]'::jsonb,
    false
  )$$,
  'P0001',
  'Student roster contains duplicate matriculation numbers',
  'Reject a roster with duplicate normalized identity values'
);
select is(
  (select count(*)::bigint from public.authorized_students where matriculation_number like 'DUP%'),
  0::bigint,
  'A rejected roster import makes no partial student changes'
);
reset role;
select lives_ok(
  $$update public.authorized_students
    set email_setup_required = false
    where id = '20000000-0000-0000-0000-000000000007'$$,
  'Prepare an unlinked student with stale email setup state'
);
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select lives_ok(
  $$select public.provision_student_auth(
    '20000000-0000-0000-0000-000000000007',
    '10000000-0000-0000-0000-000000000007',
    repeat('b', 64),
    now() + interval '1 day'
  )$$,
  'An administrator can issue a hashed activation code'
);
select is(
  (select email_setup_required
   from public.authorized_students
   where id = '20000000-0000-0000-0000-000000000007'),
  true,
  'Provisioning always requires verified email setup'
);
select ok(
  not has_table_privilege('authenticated', 'public.student_activation_codes', 'select'),
  'Students cannot read activation code hashes'
);
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000007', true);
select lives_ok(
  $$select public.redeem_student_activation_code(repeat('b', 64))$$,
  'A linked student can redeem their valid activation code once'
);
select extensions.throws_ok(
  $$select public.get_or_create_draft_ballot('30000000-0000-0000-0000-000000000001')$$,
  'P0001',
  'Student account setup is incomplete',
  'A student cannot vote before replacing the one-time password'
);
select extensions.throws_ok(
  $$select public.redeem_student_activation_code(repeat('b', 64))$$,
  'P0001',
  'Activation code is invalid, expired, or already used',
  'An activation code cannot be redeemed twice'
);
select lives_ok(
  $$select public.complete_student_password_setup()$$,
  'A student with a redeemed code can complete password setup'
);
reset role;
select is(
  (select password_setup_required from public.authorized_students where id = '20000000-0000-0000-0000-000000000007'),
  false,
  'Completed activation clears the forced password-setup flag'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000008', true);
select is(
  (select eligible from public.get_student_vote_status('30000000-0000-0000-0000-000000000003')),
  false,
  'A student without a verified recovery email is not eligible to vote'
);
select extensions.throws_ok(
  $$select public.get_or_create_draft_ballot('30000000-0000-0000-0000-000000000003')$$,
  'P0001',
  'Student account setup is incomplete',
  'A student cannot create a ballot before verifying a recovery email'
);
select extensions.throws_ok(
  $$select public.complete_student_email_setup()$$,
  'P0001',
  'A verified personal email address is required',
  'Do not mark an unconfirmed or synthetic email as verified'
);
reset role;

update auth.users
set email = 'email-pending@example.com',
    email_confirmed_at = now()
where id = '10000000-0000-0000-0000-000000000008';
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000008', true);
select lives_ok(
  $$select public.complete_student_email_setup()$$,
  'A confirmed non-placeholder Auth email completes email setup'
);
select is(
  (select eligible from public.get_student_vote_status('30000000-0000-0000-0000-000000000003')),
  true,
  'A student becomes eligible after the database confirms email setup'
);
select public.get_or_create_draft_ballot('30000000-0000-0000-0000-000000000003') as email_gate_ballot \gset
insert into public.draft_selections (ballot_id, election_id, position_id, candidate_id)
values
  (:'email_gate_ballot', '30000000-0000-0000-0000-000000000003', '40000000-0000-0000-0000-000000000006', '50000000-0000-0000-0000-000000000007');
reset role;
update public.authorized_students
set email_setup_required = true
where id = '20000000-0000-0000-0000-000000000008';
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000008', true);
select extensions.throws_ok(
  $$select public.finalize_ballot('30000000-0000-0000-0000-000000000003')$$,
  'P0001',
  'Student account setup is incomplete',
  'Email setup gate prevents finalizing an existing draft'
);
select is(
  (select count(*)::bigint from public.draft_selections where ballot_id = :'email_gate_ballot'),
  0::bigint,
  'Email setup RLS hides previously saved draft selections'
);
reset role;
select is(
  (select count(*)::bigint from public.voter_participation
   where election_id = '30000000-0000-0000-0000-000000000003'
     and student_id = '20000000-0000-0000-0000-000000000008'),
  0::bigint,
  'Blocked finalization records no turnout or ballot'
);

select * from extensions.finish();
rollback;
