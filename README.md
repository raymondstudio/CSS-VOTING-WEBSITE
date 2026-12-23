# FUTMINNA Cyber Security Department Election Platform

## Summary

This repository contains a Next.js implementation of the FUTMINNA Cyber Security Department election platform. It includes:

- Premium public landing page with configured election dates and countdown
- Cyber Security Students Association emblem, yellow CTAs, and responsive student navigation
- Matriculation-number sign-in with forced private-password and verified-email setup
- Student dashboard, private draft ballot, final review, and atomic submission
- Results page gated by database publication state
- Administrator-only roster import, account provisioning, election controls, candidate management, and announcements
- Supabase schema, RLS, audit history, election transitions, and anonymous final ballot storage

Development values in `lib/fixtures.ts` are fixtures and are not used by production-facing election routes. Production pages use database records and show explicit unavailable/setup states when the database has not been configured.

## Dependencies

- Next.js App Router
- React and TypeScript
- Tailwind CSS
- Supabase SSR and JavaScript clients
- CSV Parse
- TypeScript test runner (`tsx`)
- Motion
- Lucide React

## Run locally

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`.

Without Supabase variables, public pages show an explicit setup/unavailable state and authenticated routes cannot be used.

## Supabase setup

1. Create a Supabase project.
2. Add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `NEXT_PUBLIC_SITE_URL` to `.env.local`.
3. Keep `SUPABASE_SERVICE_ROLE_KEY` server-only and never expose it to client code.
4. Before running any migration, use a direct PostgreSQL connection to inspect state:
   ```bash
   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/preflight.sql
   ```
   `supabase/preflight.sql` is read-only, not a migration. It reports migration versions, relation counts, and selected policies without displaying student records. It can also be run in the Supabase SQL Editor. For a database that already has migrations or data, do not replay this list: inspect its current state, back it up, and apply only forward migrations confirmed to be missing.
5. Only for a new, empty project, apply migrations in timestamp order through the Supabase migration workflow:
   - `supabase/migrations/202612220301_create_election_platform.sql`
   - `supabase/migrations/202612220302_harden_election_integrity.sql`
   - `supabase/migrations/202612220303_student_activation_and_roster.sql`
   - `supabase/migrations/202612220304_administration_and_candidate_media.sql`
   - `supabase/migrations/202612220305_student_email_verification.sql`
6. Enable the Supabase Auth email/password provider and email confirmations. Student accounts use an internal synthetic Auth alias (`student-<student UUID>@login.invalid`) until they add a personal address. In Supabase Auth settings, disable **Secure email change** so verification does not require the inaccessible synthetic address, and set the **Change email address** template to include `{{ .Token }}` for the six-digit OTP. Configure the project Site URL and redirect allow-list to include `${NEXT_PUBLIC_SITE_URL}/auth/callback`.
7. If no administrator exists, create an operator-controlled Auth user through **Authentication → Users** in the Supabase Dashboard, confirm its email, and copy its Auth UUID. In the trusted SQL Editor, grant the role:
   ```sql
   insert into public.admin_roles (user_id, role)
   values ('<BOOTSTRAP_AUTH_USER_UUID>'::uuid, 'admin');
   ```
   Use **Administrator sign in** at `/admin-login`. Never grant an admin role through client code or expose the service-role key. Remove this temporary role only after the first listed student's administrator access has been verified.
8. In **Admin → Students**, upload the private roster CSV generated from the supplied PDF. It must contain only `full_name` and `matriculation_number`; preview it and confirm the expected 12 records before importing. The roster file is deliberately not committed to this repository because it contains student personal information.
9. Provision each imported student separately from the student record. Enter their Student ID as the temporary password, then have them sign in with their matriculation number and Student ID. At first sign-in they must create a private password and add a personal email; the portal and ballot stay locked until that email is verified with the six-digit code.
10. After the first listed student has completed password setup and verified their personal email, run this guarded insert in the trusted SQL Editor, replacing the placeholder with that student's matriculation number:
   ```sql
   insert into public.admin_roles (user_id, role)
   select s.auth_user_id, 'admin'
   from public.authorized_students s
   join auth.users u on u.id = s.auth_user_id
   where s.matriculation_number = '<FIRST_LISTED_STUDENT_MATRICULATION_NUMBER>'
     and s.auth_user_id is not null
     and s.eligible
     and s.account_status = 'verified'
     and not s.password_setup_required
     and not s.email_setup_required
     and u.email_confirmed_at is not null
     and lower(u.email) not like '%@login.invalid'
   on conflict (user_id) do nothing;
   ```
   Confirm exactly one row was inserted (or independently verify the role if it already existed). If no row is inserted, stop and resolve the student's account setup; do not bypass the guard. Verify they can reach `/admin`, then remove the bootstrap administrator role using its UUID:
   ```sql
   delete from public.admin_roles
   where user_id = '<BOOTSTRAP_AUTH_USER_UUID>'::uuid;
   ```
   Keep at least one trusted administrator at all times. Do not promote an account while password or email setup is pending.
11. Add future students in **Admin → Students** with CSV headers `full_name` and `matriculation_number`. For each newly imported eligible student, use the individual provisioning control; never include Student IDs in CSV files.
12. Configure and verify the election schedule, positions, candidates, and administrator roles before opening voting. Results remain hidden until an administrator closes and explicitly publishes them.

A student promoted to administrator must first be imported, provisioned, complete password setup, and verify a recovery email. A trusted database operator can then add that linked Auth UUID to `admin_roles`; the student portal shows the administration link only when `is_admin()` authorizes the session, and all `/admin` routes independently enforce the server-side role check.

The temporary Student ID is present in the supplied PDF, so anyone who obtains that list could claim an unactivated account during its 24-hour activation window. Keep the PDF private and provision accounts only through the trusted administrator UI. Random, privately delivered activation codes are safer for a high-stakes election. If an activation expires or is interrupted, contact a trusted operator; this app does not yet provide self-service activation recovery or code reissue.

Do not grant the service-role key to browser code or expose identity fields through public queries.

The service-role key is used only by server-side student sign-in, account provisioning, and password-recovery lookups. It is imported through a `server-only` module, is not included in client components, and must remain in a private server environment variable.

### Safe migration recovery

The migration files are ordered by timestamp and the follow-up migration now checks that all foundation relations exist before changing any data. Do not run `202612220302_harden_election_integrity.sql` by itself, and do not use `db reset`, drop tables, or replay a migration merely because a previous attempt returned an error.

Review the read-only preflight output first:

- **Ledger has neither version and all foundation relations are absent:** apply 301, verify it committed, then apply 302.
- **Ledger records 301:** do not edit or rerun 301 against that database. Compare its live table/constraint/function state to the migration and use a new forward-only repair migration if anything is missing.
- **No ledger entry but any relations/rows exist:** treat as a partial/manual execution. Back up, inspect columns/constraints/RLS and row counts, then reconcile those objects; preserve all student, election, candidate, draft, and ballot rows.
- **Ledger records 302 or later migration state:** do not replay either migration. Verify the resulting schema and use a new forward migration for corrections.

`supabase/preflight.sql` prints only migration versions, relation presence/counts, selected function/type presence, and relevant RLS policies; it does not select personal student rows. The PostgREST API can report a relation as unavailable when it is absent or not exposed, so API 404 responses alone do not prove the migration ledger or all PostgreSQL objects are empty. A direct SQL preflight is required before DDL.

## Database behavior

The migration establishes:

- Elections and status history
- Dynamically ordered positions
- Candidates and disqualification state
- Authorized, eligible student records
- Draft and finalized ballot structures
- Atomic `finalize_ballot` RPC enforcement
- Pause and resume election transition RPC
- Results publication RPC guarded by visibility
- Administrative roles
- Announcements and audit logs
- Row-level security policies

The first migration defines the base schema. Migrations 302-305 add anonymous final ballots, hardened RPCs, student activation, roster import, audited administrator operations, candidate media storage, and the verified-email voting gate. Migration 305 is forward-only: inspect live migration state first and never replay earlier migrations against a database that has already received them.

## Secret ballot schema decision

The original `ballots.student_id` relationship made every final selection joinable to a student. The follow-up migration first moves existing submitted ballots into anonymous ballot tables and creates a separate `voter_participation` table with one unique row per eligible student and election. Final selection rows reference only anonymous ballot IDs; they do not reference the participation record or student. Anonymous ballots do not retain submission timestamps, avoiding direct correlation with the voter participation timestamp. Draft ballot rows remain linked to the student because users must be able to retrieve and edit their own drafts before submission.

Finalization atomically records participation, copies a complete validated draft into anonymous ballot tables, and deletes the identity-linked draft. The unique participation constraint prevents duplicate voting and supports turnout counts without exposing candidate choices through a relational join. Administrators receive published aggregates, not raw anonymous selections. Database owners and Supabase service-role users remain trusted infrastructure operators and can inspect database contents; stronger protection against privileged-operator correlation requires external cryptographic/operational controls beyond ordinary PostgreSQL RLS.

The migration intentionally does not use or return a ballot receipt identifier. Returning an identifier that can be correlated with selections would undermine secrecy. It snapshots eligible students per election and records changes through an audited admin RPC so turnout denominators are election-specific.

## Hardened database behavior

The follow-up migration adds:

- `get_or_create_draft_ballot()` which resolves the student from `auth.uid()`, checks verified eligibility and open voting state, and returns only that student's unsubmitted draft.
- Composite foreign keys and a trigger to validate draft and anonymous selections against the same election and position, active status, candidate qualification, and ballot state.
- `finalize_ballot(election_id)` which accepts no client-provided selections or unused idempotency token; it validates the complete saved draft and atomically finalizes it exactly once.
- A separate `voter_participation` record to enforce one vote per student/election without retaining an identity-to-choice join.
- Accurate published aggregation and explicit, valid election state transitions.
- Restricted execution grants on security-definer functions and protected administrator-role records.

Direct SQL access to student-linked draft records is limited by RLS. Privileged credentials must remain server-only. Public result access is through the publication-checked aggregation function; raw final ballot tables are not granted to client roles.

Database behavior tests live in `supabase/tests/election_security.sql` and `supabase/tests/concurrent_finalize.sh`. They are intended to run against a disposable Supabase/PostgreSQL test database after applying all five migrations:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/election_security.sql
DATABASE_URL="$DATABASE_URL" bash supabase/tests/concurrent_finalize.sh
```

The pgTAP suite covers student authorization, account and election eligibility, roster import, activation-code redemption, cross-election/candidate integrity, incomplete and duplicate submissions, state-transition permissions, result visibility/aggregation, turnout, and protected table/function privileges. The concurrency script creates disposable test rows and races two finalization transactions; run only against a disposable database. Do not report database authorization, concurrency, or ballot-secrecy tests as passed until these scripts have run against a configured disposable database.

## File structure

```text
app/
  page.tsx              Public landing page
  login/page.tsx        Student authentication
  portal/               Student dashboard and ballot
  results/page.tsx      Visibility-controlled result centre
  admin/                Administration shell
  favicon.ico           Valid browser-tab favicon
  icon.png              Next.js application icon
  apple-icon.png        Home-screen icon
components/
  brand.tsx             Cyber Security Students Association emblem and brand lockup
  countdown.tsx         Deadline countdown
public/
  cyber-security-emblem.png  Transparent logo asset used by the shared brand
lib/
  fixtures.ts           Development-only fixture data
  supabase/             Browser and server Supabase clients
supabase/migrations/    PostgreSQL and RLS migration
```

## Identity, roster, and ballot operations

- The authorized roster stores only full name and normalized matriculation number as student identity fields. Auth links, global eligibility, account status, activation state, and audit records are internal control metadata.
- Roster CSV import requires `full_name` and `matriculation_number`, ignores unrelated columns, rejects invalid/duplicate normalized numbers, is limited to 5 MB / 10,000 rows, and executes as one database transaction. Existing names are preserved unless the administrator explicitly selects the update option; CSV imports do not modify Auth links or eligibility.
- Account provisioning accepts the Student ID as the temporary Auth password, stores only its SHA-256 hash for one-time activation, and expires activation after 24 hours. Successful first sign-in consumes it once, requires a new 12-character-minimum password, and requires a verified recovery email before voting. Student IDs are intentionally not imported or stored in the roster.
- Student sign-in has no application-level rate limiter; enforce appropriate Supabase Auth and deployment-edge throttles before production. There is also no self-service activation recovery or code reissue flow, so interrupted provisioning requires trusted administrator intervention.
- The login form identifies the Student ID as the temporary first password. This credential is predictable to anyone with the student list: keep that list private, provision accounts only through the trusted admin page, and understand that an attacker with the list could claim an unactivated account during its 24-hour activation window. A random privately delivered activation code is safer and should be preferred for any public or high-stakes election.
- Auth uses Supabase's email/password provider with an internal synthetic alias because password sign-in requires an email or phone identifier. After email verification, sign-in resolves the linked Auth user's current email server-side, rather than assuming the synthetic alias is unchanged. Confirm on the actual project that `.invalid` aliases are accepted before issuing accounts.
- Email verification is required by both application routing and database controls: RLS hides existing drafts, draft-selection validation blocks writes, and triggers block ballot creation or participation until the Auth email is confirmed. Password recovery accepts matriculation numbers, returns the same response regardless of account existence, and sends reset instructions only to a confirmed personal email.
- Supabase Auth settings are required for email setup: email confirmations enabled, **Secure email change** disabled (the old synthetic alias cannot receive mail), the Change email address template includes `{{ .Token }}`, and the redirect allow-list includes the production callback URL. The reset-password flow also requires the production `NEXT_PUBLIC_SITE_URL`.
- First-login password setup updates only the password. Personal email is added and verified in a separate OTP step; Secure email change and the Change email address template affect that email step, not password creation. If Auth rejects either operation, the application now records only the provider status/code/type (never the submitted password, activation value, or email) and shows a safe actionable error.
- The result page calls only the publication-checked aggregate RPC. Raw participation, student-linked drafts, and anonymous candidate selections are not granted to client roles. Admin aggregate statistics do not expose choices.
- Election transitions are explicit; scheduled pause estimates never cause automatic resumption. Voting opens/closes only through authorized database functions and database time-window checks.
- Candidate photos are public media after upload. The admin upload route restricts type, checks file signatures, and enforces the 5 MB limit; do not upload private or sensitive imagery.

## Validation

```bash
npm test
npm run lint
npm run build
```

Static/unit tests do not replace the Supabase database tests. The SQL migrations and pgTAP/concurrency suite have not been run against the target database in this workspace because a direct PostgreSQL connection was unavailable. Do not claim production readiness until the read-only migration preflight, all database tests, and an end-to-end authorization/secrecy review have passed on a disposable project.
