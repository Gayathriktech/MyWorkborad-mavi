-- =====================================================================
-- 011 — Each task can belong to a team / department (Sales, Testing, …).
-- Run once in Supabase: SQL Editor → paste → Run.
--
--   * New "Team / Department" on every task. The Admin picks the team, then
--     a member of that team as the assignee.
--   * That team's Team Lead can see and update the task too.
--   * A User can't change a task's team (same as other details).
-- =====================================================================
alter table public.tasks add column if not exists team_id uuid references public.teams(id) on delete set null;
create index if not exists tasks_team_idx on public.tasks(team_id);

-- Existing tasks take the team of their project (done before the protection trigger below).
drop trigger if exists tasks_protect_team on public.tasks;
update public.tasks t set team_id = p.team_id
  from public.projects p where p.id = t.project_id and t.team_id is null and p.team_id is not null;

-- Am I the lead of this task's team?
create or replace function public.leads_task_team(tm uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select tm is not null and public.my_role() in ('lead','admin')
     and exists (select 1 from public.teams where id = tm and lead_id = auth.uid())
$$;
grant execute on function public.leads_task_team(uuid) to authenticated;

drop policy if exists task_read on public.tasks;
create policy task_read on public.tasks for select
  using (tenant_id = public.my_tenant() and (
           public.is_admin()
        or (public.my_role() = 'lead' and public.is_project_member(project_id))
        or public.leads_task_team(team_id)
        or (assignee_id = auth.uid() and public.is_project_member(project_id))));

drop policy if exists task_update on public.tasks;
create policy task_update on public.tasks for update
  using (tenant_id = public.my_tenant() and (
           public.is_admin() or public.leads_project(project_id) or public.leads_task_team(team_id)
        or assignee_id = auth.uid() or reporter_id = auth.uid()))
  with check (tenant_id = public.my_tenant());

-- Users can't move a task to another team.
create or replace function public.protect_task_team() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- auth.uid() is empty for the Supabase dashboard / server; only app users are checked.
  if auth.uid() is not null and new.team_id is distinct from old.team_id
     and not (public.is_admin() or public.leads_project(old.project_id) or public.leads_task_team(old.team_id)) then
    raise exception 'Only an admin or the team lead can change the team of a task';
  end if;
  return new;
end $$;
drop trigger if exists tasks_protect_team on public.tasks;
create trigger tasks_protect_team before update of team_id on public.tasks
  for each row execute function public.protect_task_team();


-- The task's team lead can edit details too (other users: move, tick subtasks, comment).
create or replace function public.protect_task_fields() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  old_len int := jsonb_array_length(coalesce(old.comments, '[]'::jsonb));
  kept jsonb;
  added_by_others int;
  old_sub jsonb;
  new_sub jsonb;
begin
  if not (public.is_admin() or public.leads_project(old.project_id) or public.leads_task_team(old.team_id)) then
    if new.status = 'blocked' and old.status is distinct from 'blocked' then
      raise exception 'Only an admin or the team lead can mark a task as Blocked';
    end if;
    if (new.title, new.description, new.priority, new.assignee_id, new.reporter_id, new.story_points,
        new.sprint_id, new.tags, new.due_date, new.project_id, new.tenant_id, new.key)
       is distinct from
       (old.title, old.description, old.priority, old.assignee_id, old.reporter_id, old.story_points,
        old.sprint_id, old.tags, old.due_date, old.project_id, old.tenant_id, old.key) then
      raise exception 'Users can only move their tasks, tick subtasks and add comments';
    end if;
    -- Comments: existing ones stay exactly as they were; new ones must be your own.
    select coalesce(jsonb_agg(e order by i), '[]'::jsonb) into kept
      from jsonb_array_elements(coalesce(new.comments, '[]'::jsonb)) with ordinality t(e, i) where i <= old_len;
    select count(*) into added_by_others
      from jsonb_array_elements(coalesce(new.comments, '[]'::jsonb)) with ordinality t(e, i)
      where i > old_len and coalesce(e->>'userId', '') <> auth.uid()::text;
    if kept is distinct from coalesce(old.comments, '[]'::jsonb) or added_by_others > 0 then
      raise exception 'Users can add their own comments but cannot change or remove comments';
    end if;
    -- Subtasks: only the tick (completed) may change.
    select coalesce(jsonb_agg(e - 'completed' order by i), '[]'::jsonb) into old_sub
      from jsonb_array_elements(coalesce(old.subtasks, '[]'::jsonb)) with ordinality t(e, i);
    select coalesce(jsonb_agg(e - 'completed' order by i), '[]'::jsonb) into new_sub
      from jsonb_array_elements(coalesce(new.subtasks, '[]'::jsonb)) with ordinality t(e, i);
    if old_sub is distinct from new_sub then
      raise exception 'Users can tick subtasks but cannot add, rename or remove them';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
