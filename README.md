# FUTMINNA Cyber Security Department Election Platform

## Summary

This repository contains a Next.js implementation of the FUTMINNA Cyber Security Department election platform. The first implementation stage includes:

- Premium public landing page with configured election dates and countdown
- Temporary department wordmark and replaceable official-logo slot
- Student sign-in surface backed by Supabase when configured
- Student dashboard and account settings
- Multi-position candidate selection and ballot review interface
- Hidden-by-default public results page
- Administration layout and operational placeholders
- Supabase schema, RLS, audit, election transition, and atomic ballot finalization SQL

Development candidate, election, and student values are isolated in `lib/fixtures.ts`. They are explicitly UI fixtures and must not be presented as election data or official records.

## Dependencies

- Next.js App Router
- React and TypeScript
- Tailwind CSS
- Supabase SSR and JavaScript clients
- Motion
- Lucide React

## Run locally

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`.

Without Supabase variables, the application remains usable as a development interface. The login page reports that authentication is not configured.

## Supabase setup

1. Create a Supabase project.
2. Add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` to `.env.local`.
3. Keep `SUPABASE_SERVICE_ROLE_KEY` server-only and never expose it to client code.
4. Apply migrations in timestamp order, including:
   - `supabase/migrations/202612220301_create_election_platform.sql`
   - `supabase/migrations/202612220302_harden_election_integrity.sql`
5. Configure Supabase Auth for invitation or provisioning flows.
6. Link each authenticated auth user to `authorized_students.auth_user_id` only through a server-side verified provisioning process.
7. Create approved admin rows in `admin_roles`.
8. Configure a private or public Supabase Storage bucket policy for candidate portraits according to your media requirements.
9. Enable Supabase Realtime only after public result views and visibility policies are approved.

Do not grant the service-role key to browser code or expose identity fields through public queries.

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

The initial migration is retained for history. Apply the follow-up security migration after it for the hardened behavior documented below.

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

Database behavior tests live in `supabase/tests/election_security.sql` and `supabase/tests/concurrent_finalize.sh`. They are intended to run against a disposable Supabase/PostgreSQL test database after applying both migrations:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/election_security.sql
DATABASE_URL="$DATABASE_URL" bash supabase/tests/concurrent_finalize.sh
```

The pgTAP suite covers student authorization, account and election eligibility, cross-election/candidate integrity, incomplete and duplicate submissions, state-transition permissions, result visibility/aggregation, turnout, and protected table/function privileges. The concurrency script creates disposable test rows and races two finalization transactions; run only against a disposable database.

## File structure

```text
app/
  page.tsx              Public landing page
  login/page.tsx        Student authentication
  portal/               Student dashboard and ballot
  results/page.tsx      Visibility-controlled result centre
  admin/                Administration shell
components/
  brand.tsx             Temporary departmental wordmark
  countdown.tsx         Deadline countdown
lib/
  fixtures.ts           Development-only fixture data
  supabase/             Browser and server Supabase clients
supabase/migrations/    PostgreSQL and RLS migration
```

## Backend work still required

- Provision and link authorized student accounts through a server-only invitation flow
- Implement authenticated server data loading for the portal
- Persist drafts and call `finalize_ballot` atomically
- Implement live election and draft state from Supabase
- Add CSV student import and eligibility management
- Add election, position, candidate, announcement, and audit administration actions
- Upload and serve approved candidate portraits from Supabase Storage
- Enable realtime result subscription only after visibility rules are verified
- Add end-to-end election integrity and authorization tests

## Validation

```bash
npm run lint
npm run build
```
