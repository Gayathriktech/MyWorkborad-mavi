-- =====================================================================
-- A User who is assigned a task in a project they are not a member of
-- can see that project's name (so the task shows up for them), but still
-- only the tasks assigned to them there, not the project's other tasks.
-- =====================================================================
create or replace function public.has_task_in_project(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.tasks where project_id = p and assignee_id = auth.uid())
$$;
grant execute on function public.has_task_in_project(uuid) to authenticated;

drop policy if exists project_read on public.projects;
create policy project_read on public.projects for select
  using (tenant_id = public.my_tenant() and (
           public.is_admin()
        or public.is_project_member(id)
        or public.has_task_in_project(id)));
