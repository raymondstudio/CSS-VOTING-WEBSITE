-- Extend election_status enum with draft and archived states.
-- Kept in its own migration so the new enum values are committed before
-- functions, policies, and checks reference them in 202612270002.

alter type public.election_status add value if not exists 'draft' before 'upcoming';
alter type public.election_status add value if not exists 'archived' after 'results_published';
