-- =====================================================================
-- Users (role "user") view what admins and team leads assign.
-- They can only move their own tasks between statuses (not to Blocked).
-- Creating tasks or meetings is for Admins and Team Leads.
-- =====================================================================

drop policy if exists task_insert on public.tasks;
create policy task_insert on public.tasks for insert
  with check (tenant_id = public.my_tenant() and (public.is_admin() or public.leads_project(project_id)));

drop policy if exists meeting_insert on public.meetings;
create policy meeting_insert on public.meetings for insert
  with check (tenant_id = public.my_tenant() and organizer_id = auth.uid() and public.my_role() in ('admin','lead'));

create or replace function public.protect_task_fields() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.leads_project(old.project_id)) then
    -- Users: status only, never Blocked, everything else stays as the admin set it.
    if new.status = 'blocked' and old.status is distinct from 'blocked' then
      raise exception 'Only an admin or the project lead can mark a task as Blocked';
    end if;
    if (new.title, new.description, new.priority, new.assignee_id, new.reporter_id, new.story_points,
        new.sprint_id, new.tags, new.due_date, new.subtasks, new.comments, new.project_id, new.tenant_id, new.key)
       is distinct from
       (old.title, old.description, old.priority, old.assignee_id, old.reporter_id, old.story_points,
        old.sprint_id, old.tags, old.due_date, old.subtasks, old.comments, old.project_id, old.tenant_id, old.key) then
      raise exception 'Users can only change the status of their own tasks';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
