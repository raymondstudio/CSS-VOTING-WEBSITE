-- Read-only migration-state inspection. Run with psql against the target database.
-- This reports metadata and row counts only; it does not display student records.

select current_database() as database_name, current_user as database_role;

do $migration_ledger_check$
declare
  applied_versions text;
begin
  if to_regclass('supabase_migrations.schema_migrations') is null then
    raise notice 'Supabase migration ledger is unavailable in this database session';
  else
    execute
      'select coalesce(string_agg(version::text, '','' order by version::text), ''none'')
       from supabase_migrations.schema_migrations
       where version::text in ($1, $2, $3, $4, $5, $6, $7, $8, $9)'
    into applied_versions
    using
      '202612220301',
      '202612220302',
      '202612220303',
      '202612220304',
      '202612220305',
      '202612220306',
      '202612270001',
      '202612270002',
      '202612280001';
    raise notice 'Election migration versions recorded: %', applied_versions;
  end if;
end;
$migration_ledger_check$;

do $election_objects_check$
declare
  object_name text;
  row_count bigint;
  enum_labels text;
  table_names constant text[] := array[
    'admin_roles',
    'authorized_students',
    'elections',
    'positions',
    'candidates',
    'ballots',
    'draft_ballots',
    'draft_selections',
    'final_selections',
    'voter_participation',
    'election_eligibility',
    'anonymous_ballots',
    'anonymous_selections',
    'student_activation_codes',
    'result_corrections',
    'audit_logs',
    'election_state_history'
  ];
begin
  foreach object_name in array table_names loop
    if to_regclass(format('public.%I', object_name)) is null then
      raise notice 'public.%: absent', object_name;
    else
      execute format('select count(*) from public.%I', object_name) into row_count;
      raise notice 'public.%: present, rows=%', object_name, row_count;
    end if;
  end loop;

  select coalesce(string_agg(e.enumlabel, ',' order by e.enumsortorder), 'none')
  into enum_labels
  from pg_enum e
  join pg_type t on t.oid = e.enumtypid
  join pg_namespace n on n.oid = t.typnamespace
  where n.nspname = 'public' and t.typname = 'election_status';

  raise notice 'public.election_status labels: %', enum_labels;
  raise notice 'public.is_admin(): %', to_regprocedure('public.is_admin()');
  raise notice 'public.is_super_admin(): %', to_regprocedure('public.is_super_admin()');
  raise notice 'public.get_admin_profile(): %', to_regprocedure('public.get_admin_profile()');
  raise notice 'public.apply_result_adjustment(): %',
    to_regprocedure('public.apply_result_adjustment(uuid,uuid,uuid,integer,text,text)');
  raise notice 'public.complete_student_email_setup(): %',
    to_regprocedure('public.complete_student_email_setup()');
  raise notice 'elections.description column: %',
    exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'elections' and column_name = 'description'
    );
  raise notice 'positions.max_selections column: %',
    exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'positions' and column_name = 'max_selections'
    );
  raise notice 'authorized_students.student_id_number column: %',
    exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'authorized_students' and column_name = 'student_id_number'
    );
  raise notice 'authorized_students.email_setup_required column: %',
    exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'authorized_students' and column_name = 'email_setup_required'
    );
end;
$election_objects_check$;

select schemaname, tablename, policyname, permissive, roles, cmd
from pg_policies
where schemaname = 'public'
  and tablename in (
    'authorized_students',
    'elections',
    'positions',
    'candidates',
    'ballots',
    'draft_ballots',
    'draft_selections',
    'final_selections',
    'voter_participation',
    'anonymous_ballots',
    'anonymous_selections',
    'admin_roles'
  )
order by tablename, policyname;
