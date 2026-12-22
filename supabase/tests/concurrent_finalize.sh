#!/usr/bin/env bash
set -euo pipefail

: "${DATABASE_URL:?Set DATABASE_URL to a disposable migrated Supabase/PostgreSQL test database}"

student_user_id="$(python -c 'import uuid; print(uuid.uuid4())')"
admin_user_id="$(python -c 'import uuid; print(uuid.uuid4())')"
student_id="$(python -c 'import uuid; print(uuid.uuid4())')"
election_id="$(python -c 'import uuid; print(uuid.uuid4())')"
position_id="$(python -c 'import uuid; print(uuid.uuid4())')"
candidate_id="$(python -c 'import uuid; print(uuid.uuid4())')"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q <<SQL
insert into auth.users (id, aud, role, email, encrypted_password, created_at, updated_at)
values
  ('$student_user_id', 'authenticated', 'authenticated', '$student_user_id@test.invalid', '', now(), now()),
  ('$admin_user_id', 'authenticated', 'authenticated', '$admin_user_id@test.invalid', '', now(), now());
insert into public.admin_roles (user_id, role) values ('$admin_user_id', 'admin');
insert into public.authorized_students
  (id, auth_user_id, matriculation_number, full_name, eligible, account_status, password_setup_required, email_setup_required)
values
  ('$student_id', '$student_user_id', upper('$student_user_id'), 'Concurrent Finalization Student',
   true, 'verified', false, false);
insert into public.elections (id, title, status, starts_at, ends_at)
values ('$election_id', 'Concurrent finalization test', 'upcoming', now() - interval '1 minute', now() + interval '10 minutes');
insert into public.election_eligibility (election_id, student_id)
select '$election_id', id from public.authorized_students where auth_user_id = '$student_user_id';
select set_config('request.jwt.claim.sub', '$admin_user_id', false);
insert into public.positions (id, election_id, title, sort_order)
values ('$position_id', '$election_id', 'Concurrent test position', 1);
insert into public.candidates (election_id, position_id, full_name)
values ('$election_id', '$position_id', 'Concurrent test candidate')
returning id;
select public.transition_election('$election_id', 'open');
SQL

candidate_id="$(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -Atq -c \
  "select id from public.candidates where election_id = '$election_id' and position_id = '$position_id'")"

ballot_id="$(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -Atq <<SQL | tail -n 1
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '$student_user_id', true);
select public.get_or_create_draft_ballot('$election_id');
commit;
SQL
)"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q <<SQL
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '$student_user_id', true);
insert into public.draft_selections (ballot_id, election_id, position_id, candidate_id)
values ('$ballot_id', '$election_id', '$position_id', '$candidate_id');
commit;
SQL

first_log="$(mktemp)"
second_log="$(mktemp)"
trap 'rm -f "$first_log" "$second_log"' EXIT

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q >"$first_log" 2>&1 <<SQL &
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '$student_user_id', true);
select public.finalize_ballot('$election_id');
commit;
SQL
first_pid=$!

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q >"$second_log" 2>&1 <<SQL &
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '$student_user_id', true);
select public.finalize_ballot('$election_id');
commit;
SQL
second_pid=$!

first_status=0
second_status=0
wait "$first_pid" || first_status=$?
wait "$second_pid" || second_status=$?

successes=0
if (( first_status == 0 )); then successes=$((successes + 1)); fi
if (( second_status == 0 )); then successes=$((successes + 1)); fi

if (( successes != 1 )); then
  printf 'Expected exactly one successful finalization; got %s\n' "$successes" >&2
  cat "$first_log" "$second_log" >&2
  exit 1
fi

record_counts="$(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -Atq -F '|' -c \
  "select
    (select count(*) from public.voter_participation where election_id = '$election_id' and student_id = '$student_id'),
    (select count(*) from public.anonymous_ballots where election_id = '$election_id'),
    (select count(*) from public.anonymous_selections s join public.anonymous_ballots b on b.id = s.ballot_id where b.election_id = '$election_id')")"
if [[ "$record_counts" != "1|1|1" ]]; then
  printf 'Expected one participation row, anonymous ballot, and selection; got %s\n' "$record_counts" >&2
  cat "$first_log" "$second_log" >&2
  exit 1
fi

printf 'PASS: exactly one of two concurrent finalization attempts succeeded.\n'
