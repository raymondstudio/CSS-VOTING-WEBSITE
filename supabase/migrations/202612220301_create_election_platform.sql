begin;

create type election_status as enum ('upcoming', 'open', 'paused', 'closed', 'results_published');
create type announcement_type as enum ('general', 'deadline', 'emergency', 'pause', 'resume', 'closure', 'results');

create table public.admin_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin', 'super_admin')),
  created_at timestamptz not null default now()
);

create table public.authorized_students (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  matriculation_number text not null unique
    check (
      matriculation_number = upper(regexp_replace(btrim(matriculation_number), '[[:space:]]+', '', 'g'))
      and length(matriculation_number) > 0
    ),
  full_name text not null check (length(btrim(full_name)) > 0),
  eligible boolean not null default true,
  account_status text not null default 'verified',
  password_setup_required boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.elections (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  status election_status not null default 'upcoming',
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  resume_at timestamptz,
  results_visible boolean not null default false,
  realtime_results boolean not null default false,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint valid_election_window check (ends_at > starts_at)
);

create table public.positions (
  id uuid primary key default gen_random_uuid(),
  election_id uuid not null references public.elections(id) on delete cascade,
  title text not null,
  sort_order integer not null default 0,
  active boolean not null default true,
  unique (election_id, title),
  unique (election_id, id)
);

create table public.candidates (
  id uuid primary key default gen_random_uuid(),
  election_id uuid not null references public.elections(id) on delete cascade,
  position_id uuid not null references public.positions(id) on delete restrict,
  full_name text not null,
  portrait_url text,
  level text,
  biography text,
  manifesto text,
  active boolean not null default true,
  disqualified boolean not null default false,
  created_at timestamptz not null default now(),
  constraint candidate_matches_election foreign key (election_id, position_id)
    references public.positions(election_id, id) deferrable initially deferred
);

create table public.ballots (
  id uuid primary key default gen_random_uuid(),
  election_id uuid not null references public.elections(id) on delete restrict,
  student_id uuid not null references public.authorized_students(id) on delete restrict,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (election_id, student_id)
);

create table public.draft_selections (
  ballot_id uuid not null references public.ballots(id) on delete cascade,
  position_id uuid not null references public.positions(id) on delete restrict,
  candidate_id uuid not null references public.candidates(id) on delete restrict,
  updated_at timestamptz not null default now(),
  primary key (ballot_id, position_id)
);

create table public.final_selections (
  ballot_id uuid not null references public.ballots(id) on delete cascade,
  position_id uuid not null references public.positions(id) on delete restrict,
  candidate_id uuid not null references public.candidates(id) on delete restrict,
  primary key (ballot_id, position_id)
);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  election_id uuid references public.elections(id) on delete cascade,
  title text not null,
  message text not null,
  type announcement_type not null default 'general',
  published_at timestamptz,
  expires_at timestamptz,
  visible boolean not null default false,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  admin_id uuid not null references auth.users(id),
  action text not null,
  context jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.election_state_history (
  id bigint generated always as identity primary key,
  election_id uuid not null references public.elections(id) on delete cascade,
  previous_status election_status,
  next_status election_status not null,
  admin_id uuid not null references auth.users(id),
  context jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index authorized_students_matriculation_idx on public.authorized_students (matriculation_number);
create index authorized_students_name_idx on public.authorized_students (full_name);
create index candidates_election_position_idx on public.candidates (election_id, position_id);
create index final_selections_candidate_idx on public.final_selections (candidate_id);
create index announcements_active_idx on public.announcements (election_id, visible, published_at);
create index audit_logs_created_idx on public.audit_logs (created_at desc);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select exists (
    select 1 from public.admin_roles
    where user_id = auth.uid()
  );
$$;

create or replace function public.finalize_ballot(
  p_election_id uuid,
  p_position_candidate_ids jsonb,
  p_idempotency_key text default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_student public.authorized_students;
  v_election public.elections;
  v_ballot_id uuid;
  v_position_count integer;
  v_selected_count integer;
  v_entry record;
begin
  select * into v_student
  from public.authorized_students
  where auth_user_id = auth.uid();

  if v_student.id is null then
    raise exception 'Authenticated user is not linked to an authorized student';
  end if;

  if not v_student.eligible then
    raise exception 'Student is not eligible to vote';
  end if;

  select * into v_election
  from public.elections
  where id = p_election_id
  for update;

  if v_election.id is null or v_election.status <> 'open'
     or now() < v_election.starts_at or now() > v_election.ends_at then
    raise exception 'Election is not accepting ballots';
  end if;

  select count(*) into v_position_count
  from public.positions
  where election_id = p_election_id and active;

  select count(*) into v_selected_count
  from jsonb_array_elements(p_position_candidate_ids) element
  where true;

  if v_selected_count <> v_position_count then
    raise exception 'A selection is required for every position';
  end if;

  insert into public.ballots (election_id, student_id)
  values (p_election_id, v_student.id)
  on conflict (election_id, student_id) do nothing
  returning id into v_ballot_id;

  if v_ballot_id is null then
    select id into v_ballot_id
    from public.ballots
    where election_id = p_election_id and student_id = v_student.id;

    if exists (select 1 from public.ballots where id = v_ballot_id and submitted_at is not null) then
      raise exception 'Ballot has already been submitted';
    end if;
  end if;

  for v_entry in
    select * from jsonb_to_recordset(p_position_candidate_ids)
      as selections(position_id uuid, candidate_id uuid)
  loop
    if not exists (
      select 1
      from public.positions p
      join public.candidates c on c.position_id = p.id
      where p.id = v_entry.position_id
        and p.election_id = p_election_id
        and p.active
        and c.id = v_entry.candidate_id
        and c.election_id = p_election_id
        and c.active
        and not c.disqualified
    ) then
      raise exception 'Invalid candidate or position selection';
    end if;
  end loop;

  delete from public.final_selections where ballot_id = v_ballot_id;
  insert into public.final_selections (ballot_id, position_id, candidate_id)
  select v_ballot_id, selections.position_id, selections.candidate_id
  from jsonb_to_recordset(p_position_candidate_ids)
    as selections(position_id uuid, candidate_id uuid);

  update public.ballots
  set submitted_at = now()
  where id = v_ballot_id;

  delete from public.draft_selections where ballot_id = v_ballot_id;
  return v_ballot_id;
end;
$$;

create or replace function public.transition_election(
  p_election_id uuid,
  p_status election_status,
  p_resume_at timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_previous election_status;
begin
  if not public.is_admin() then
    raise exception 'Only administrators may change election state';
  end if;

  select status into v_previous
  from public.elections
  where id = p_election_id
  for update;

  if v_previous is null then
    raise exception 'Election not found';
  end if;

  if p_status = 'paused' and p_resume_at is null then
    raise exception 'A resume date is required when pausing voting';
  end if;

  update public.elections
  set
    status = p_status,
    resume_at = case when p_status = 'paused' then p_resume_at else null end,
    results_visible = case when p_status = 'results_published' then true else results_visible end,
    updated_at = now()
  where id = p_election_id;

  insert into public.election_state_history (
    election_id, previous_status, next_status, admin_id, context
  )
  values (
    p_election_id,
    v_previous,
    p_status,
    auth.uid(),
    jsonb_build_object('resume_at', p_resume_at)
  );

  insert into public.audit_logs (admin_id, action, context)
  values (
    auth.uid(),
    'election.status_changed',
    jsonb_build_object(
      'election_id', p_election_id,
      'previous_status', v_previous,
      'next_status', p_status,
      'resume_at', p_resume_at
    )
  );
end;
$$;

create or replace function public.get_published_results(p_election_id uuid)
returns table (
  position_id uuid,
  position_title text,
  candidate_id uuid,
  candidate_name text,
  portrait_url text,
  vote_count bigint,
  vote_percentage numeric
)
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select
    p.id,
    p.title,
    c.id,
    c.full_name,
    c.portrait_url,
    count(fs.candidate_id),
    case
      when count(*) over (partition by p.id) = 0 then 0
      else round(count(fs.candidate_id)::numeric * 100 / count(*) over (partition by p.id), 2)
    end
  from public.positions p
  join public.candidates c on c.position_id = p.id
  left join public.final_selections fs
    on fs.position_id = p.id and fs.candidate_id = c.id
  where p.election_id = p_election_id
    and p.active
    and c.active
    and not c.disqualified
    and exists (
      select 1
      from public.elections e
      where e.id = p_election_id
        and e.results_visible
        and e.status in ('closed', 'results_published')
    )
  group by p.id, p.title, c.id, c.full_name, c.portrait_url
  order by p.sort_order, c.full_name;
$$;

alter table public.admin_roles enable row level security;
alter table public.authorized_students enable row level security;
alter table public.elections enable row level security;
alter table public.positions enable row level security;
alter table public.candidates enable row level security;
alter table public.ballots enable row level security;
alter table public.draft_selections enable row level security;
alter table public.final_selections enable row level security;
alter table public.announcements enable row level security;
alter table public.audit_logs enable row level security;
alter table public.election_state_history enable row level security;

create policy "Students read their authorized identity"
on public.authorized_students for select
to authenticated
using (auth_user_id = auth.uid());

create policy "Admins manage students"
on public.authorized_students for all
to authenticated
using (public.is_admin())
with check (public.is_admin());

create policy "Public read elections"
on public.elections for select
to anon, authenticated
using (true);

create policy "Admins manage elections"
on public.elections for all
to authenticated
using (public.is_admin())
with check (public.is_admin());

create policy "Public read active positions"
on public.positions for select
to anon, authenticated
using (active = true);

create policy "Admins read all positions"
on public.positions for select
to authenticated
using (public.is_admin());

create policy "Admins insert positions"
on public.positions for insert
to authenticated
with check (public.is_admin());

create policy "Admins update positions"
on public.positions for update
to authenticated
using (public.is_admin())
with check (public.is_admin());

create policy "Public read active candidates"
on public.candidates for select
to anon, authenticated
using (active = true and disqualified = false);

create policy "Admins read all candidates"
on public.candidates for select
to authenticated
using (public.is_admin());

create policy "Admins insert candidates"
on public.candidates for insert
to authenticated
with check (public.is_admin());

create policy "Admins update candidates"
on public.candidates for update
to authenticated
using (public.is_admin())
with check (public.is_admin());

create policy "Students read their ballot"
on public.ballots for select
to authenticated
using (
  student_id in (
    select id from public.authorized_students where auth_user_id = auth.uid()
  )
);

create policy "Students manage drafts"
on public.draft_selections for all
to authenticated
using (
  ballot_id in (
    select b.id
    from public.ballots b
    join public.authorized_students s on s.id = b.student_id
    where s.auth_user_id = auth.uid() and b.submitted_at is null
  )
)
with check (
  ballot_id in (
    select b.id
    from public.ballots b
    join public.authorized_students s on s.id = b.student_id
    where s.auth_user_id = auth.uid() and b.submitted_at is null
  )
);

create policy "Public read published announcements"
on public.announcements for select
to anon, authenticated
using (
  visible = true
  and published_at is not null
  and published_at <= now()
  and (expires_at is null or expires_at > now())
);

create policy "Admins read all announcements"
on public.announcements for select
to authenticated
using (public.is_admin());

create policy "Admins insert announcements"
on public.announcements for insert
to authenticated
with check (public.is_admin());

create policy "Admins update announcements"
on public.announcements for update
to authenticated
using (public.is_admin())
with check (public.is_admin());

create policy "Admins read audit logs"
on public.audit_logs for select
to authenticated
using (public.is_admin());

create policy "Admins read state history"
on public.election_state_history for select
to authenticated
using (public.is_admin());

revoke all on function public.finalize_ballot(uuid, jsonb, text) from public, anon, authenticated;

revoke all on function public.transition_election(uuid, election_status, timestamptz) from public, anon, authenticated;

revoke all on function public.get_published_results(uuid) from public, anon, authenticated;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

commit;
