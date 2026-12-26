-- =====================================================================
-- Turn the "Placibo Technologies" workspace into a clean MaVi Solution workspace.
-- Run once in Supabase → SQL Editor → New query → paste → Run.
--
-- DELETES for this workspace only: all projects, tasks, sprints, meetings and teams.
-- KEEPS: everyone's login, name and role (Admin / Team Lead / User).
-- RENAMES the workspace to MaVi Solution (mavisolution.com), task numbers start with MV-.
-- Other companies (if any) are not touched.
--
-- This cannot be undone. Click "Download backup" in the app first if you might
-- need the old data.
-- =====================================================================
do $$
declare
  t uuid;
  n int;
begin
  select count(*) into n from public.tenants where name = 'Placibo Technologies';
  if n <> 1 then
    raise exception 'Expected exactly 1 workspace named "Placibo Technologies", found %. Nothing was changed.', n;
  end if;
  select id into t from public.tenants where name = 'Placibo Technologies';

  -- Work data (attendees, members and subtasks go with their parent rows)
  delete from public.meetings where tenant_id = t;
  delete from public.tasks    where tenant_id = t;
  delete from public.sprints  where tenant_id = t;
  delete from public.projects where tenant_id = t;
  if to_regclass('public.teams') is not null then
    execute 'delete from public.teams where tenant_id = $1' using t;
  end if;

  -- New name and look
  update public.tenants
     set name = 'MaVi Solution',
         domain = 'mavisolution.com',
         ticket_prefix = 'MV',
         tagline = '',
         logo_url = null
   where id = t;

  raise notice 'Done. Workspace is now MaVi Solution and empty.';
end $$;

-- Check: should show MaVi Solution with 0 projects and 0 tasks, and your people.
select tn.name, tn.domain,
       (select count(*) from public.projects p where p.tenant_id = tn.id) as projects,
       (select count(*) from public.tasks k where k.tenant_id = tn.id)    as tasks,
       (select count(*) from public.profiles u where u.tenant_id = tn.id) as people
  from public.tenants tn;
