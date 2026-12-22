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
4. Apply `supabase/migrations/202612220301_create_election_platform.sql` in the SQL editor or through the Supabase CLI.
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

The finalized ballot RPC checks authentication, authorized student linkage, eligibility, election state, dates, complete position coverage, candidate-position consistency, active/disqualified candidates, and duplicate finalization.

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
