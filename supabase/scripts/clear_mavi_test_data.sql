-- =====================================================================
-- Clear all TEST data in MaVi Solution, ready for real work.
-- Supabase → SQL Editor → New query → paste → Run.
--
-- DELETES (MaVi Solution only): projects, tasks, sprints, meetings, teams,
--   project access, attendance (check in / out) and leave requests.
-- KEEPS: everyone's login, name and role, the logo/brand, the workload
--   rules and the timesheet rules. Other companies are not touched.
--
-- This cannot be undone. Click "Download backup" in the app first if you
-- might need anything later.
-- =====================================================================
do $$
declare t uuid; n int;
begin
  select count(*) into n from public.tenants where name = 'MaVi Solution';
  if n <> 1 then
    raise exception 'Expected exactly 1 company named "MaVi Solution", found %. Nothing was changed.', n;
  end if;
  select id into t from public.tenants where name = 'MaVi Solution';

  if to_regclass('public.leave_requests') is not null then
    execute 'delete from public.leave_requests where tenant_id = $1' using t;
  end if;
  if to_regclass('public.attendance') is not null then
    execute 'delete from public.attendance where tenant_id = $1' using t;
  end if;
  delete from public.meetings where tenant_id = t;   -- attendees go with them
  delete from public.tasks    where tenant_id = t;
  delete from public.sprints  where tenant_id = t;
  delete from public.projects where tenant_id = t;   -- project access goes with them
  if to_regclass('public.teams') is not null then
    execute 'delete from public.teams where tenant_id = $1' using t;   -- team members go with them
  end if;

  raise notice 'MaVi Solution test data cleared. People and settings kept.';
end $$;

-- Check: everything 0 except people.
select tn.name,
       (select count(*) from public.projects p where p.tenant_id = tn.id) as projects,
       (select count(*) from public.tasks k    where k.tenant_id = tn.id) as tasks,
       (select count(*) from public.sprints s  where s.tenant_id = tn.id) as sprints,
       (select count(*) from public.meetings m where m.tenant_id = tn.id) as meetings,
       (select count(*) from public.teams x    where x.tenant_id = tn.id) as teams,
       (select count(*) from public.attendance a where a.tenant_id = tn.id) as attendance,
       (select count(*) from public.profiles u where u.tenant_id = tn.id) as people
  from public.tenants tn where tn.name = 'MaVi Solution';
