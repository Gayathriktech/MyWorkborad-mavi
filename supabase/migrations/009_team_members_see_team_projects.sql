-- =====================================================================
-- 009 — Team members automatically get access to their team's projects.
-- Run once in Supabase: SQL Editor → paste → Run.
--
-- Before: being in a team did not open the team's projects; each person had to be
-- ticked per project in "Who can see which project".
-- Now: everyone in a team can open every project that team owns. A User still sees
-- only the tasks assigned to them inside those projects.
-- Ticking a person per project still works for people outside the team.
-- =====================================================================
create or replace function public.is_project_member(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.project_members where project_id = p and user_id = auth.uid())
      or exists (select 1 from public.projects where id = p and lead_id = auth.uid())
      or exists (select 1 from public.projects pr join public.team_members tm on tm.team_id = pr.team_id
                 where pr.id = p and tm.user_id = auth.uid())
      or public.leads_team_of_project(p)
$$;
