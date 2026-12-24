-- =====================================================================
-- 008 — Teams (Sales, Administration, …), stricter User view, user comments,
--       workload limit and backlog alert settings.
-- Run once in Supabase: SQL Editor → paste → Run.
--
-- What changes
--   * Each organization can create its own teams. A team has a Team Lead and
--     members, and owns its projects, so one team's work never mixes with another's.
--   * The Team Lead sees everything in their team's projects and the full details
--     (email, phone, workload) of their team members, and manages that work.
--   * A User sees ONLY tasks assigned to them, and only in projects the admin
--     linked them to. Assigning a task to someone links them to that project.
--   * A User can move their own task (never to Blocked), tick its subtasks and add
--     comments. They still cannot edit, delete, reassign or add anything else.
--   * Admin settings: max open story points per person (warning) and how many days
--     a task may sit in the Backlog before it is highlighted.
-- =====================================================================

-- ---------- Settings on the organization ------------------------------
alter table public.tenants add column if not exists max_points_per_person int not null default 5;
alter table public.tenants add column if not exists backlog_alert_days   int not null default 7;

-- ---------- Teams -----------------------------------------------------
create table if not exists public.teams (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  name       text not null,
  lead_id    uuid references public.profiles(id) on delete set null,
  color      text not null default '#6366f1',
  created_at timestamptz not null default now()
);
create index if not exists teams_tenant_idx on public.teams(tenant_id);

create table if not exists public.team_members (
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (team_id, user_id)
);
create index if not exists team_members_user_idx on public.team_members(user_id);

alter table public.projects add column if not exists team_id uuid references public.teams(id) on delete set null;

-- ---------- Helpers ---------------------------------------------------
-- Am I the lead of the team that owns this project?
create or replace function public.leads_team_of_project(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.projects pr join public.teams t on t.id = pr.team_id
                 where pr.id = p and t.lead_id = auth.uid())
     and public.my_role() in ('lead','admin')
$$;

-- Is this person in a team I lead?
create or replace function public.in_my_team(u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.my_role() in ('lead','admin') and exists (
    select 1 from public.team_members tm join public.teams t on t.id = tm.team_id
    where tm.user_id = u and t.lead_id = auth.uid())
$$;

-- Project lead OR lead of the project's team can manage it.
create or replace function public.leads_project(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.projects
                 where id = p and lead_id = auth.uid() and public.my_role() in ('lead','admin'))
      or public.leads_team_of_project(p)
$$;

-- Member of the project, its project lead, or the lead of its team.
create or replace function public.is_project_member(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.project_members where project_id = p and user_id = auth.uid())
      or exists (select 1 from public.projects where id = p and lead_id = auth.uid())
      or public.leads_team_of_project(p)
$$;

grant execute on function public.leads_team_of_project(uuid), public.in_my_team(uuid) to authenticated;

-- ---------- Access rules ----------------------------------------------
alter table public.teams        enable row level security;
alter table public.team_members enable row level security;

-- Everyone in the organization can see team names; only the admin manages teams.
drop policy if exists team_read on public.teams;
create policy team_read on public.teams for select using (tenant_id = public.my_tenant());
drop policy if exists team_write on public.teams;
create policy team_write on public.teams for all
  using (tenant_id = public.my_tenant() and public.is_admin())
  with check (tenant_id = public.my_tenant() and public.is_admin());

-- Members list: admin, the team's lead, and the member themself.
drop policy if exists team_member_read on public.team_members;
create policy team_member_read on public.team_members for select
  using (exists (select 1 from public.teams t where t.id = team_id and t.tenant_id = public.my_tenant()
                 and (public.is_admin() or t.lead_id = auth.uid() or user_id = auth.uid())));
drop policy if exists team_member_write on public.team_members;
create policy team_member_write on public.team_members for all
  using (public.is_admin() and exists (select 1 from public.teams t where t.id = team_id and t.tenant_id = public.my_tenant()))
  with check (public.is_admin() and exists (select 1 from public.teams t where t.id = team_id and t.tenant_id = public.my_tenant()));

-- Team Lead sees full details of their team members.
drop policy if exists profile_read on public.profiles;
create policy profile_read on public.profiles for select
  using (id = auth.uid() or (tenant_id = public.my_tenant() and (public.is_admin() or public.in_my_team(id))));

-- Projects: only linked projects (membership), its lead/team lead, or admin.
drop policy if exists project_read on public.projects;
create policy project_read on public.projects for select
  using (tenant_id = public.my_tenant() and (public.is_admin() or public.is_project_member(id)));

-- Tasks: admin all; leads see their projects; a User sees only their own tasks,
-- and only in projects they are linked to.
drop policy if exists task_read on public.tasks;
create policy task_read on public.tasks for select
  using (tenant_id = public.my_tenant() and (
           public.is_admin()
        or (public.my_role() = 'lead' and public.is_project_member(project_id))
        or (assignee_id = auth.uid() and public.is_project_member(project_id))));

-- Assigning a task to someone links them to its project, so they can see it.
create or replace function public.link_assignee_to_project() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.assignee_id is not null then
    insert into public.project_members(project_id, user_id) values (new.project_id, new.assignee_id)
    on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists tasks_link_assignee on public.tasks;
create trigger tasks_link_assignee after insert or update of assignee_id, project_id on public.tasks
  for each row execute function public.link_assignee_to_project();

-- Existing tasks: link today's assignees so nobody loses a task they can see now.
insert into public.project_members(project_id, user_id)
  select distinct project_id, assignee_id from public.tasks where assignee_id is not null
on conflict do nothing;

-- Users: move (not to Blocked), tick subtasks, add their own comments. Nothing else.
create or replace function public.protect_task_fields() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  old_len int := jsonb_array_length(coalesce(old.comments, '[]'::jsonb));
  kept jsonb;
  added_by_others int;
  old_sub jsonb;
  new_sub jsonb;
begin
  if not (public.is_admin() or public.leads_project(old.project_id)) then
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

-- ---------- Permissions & live updates --------------------------------
grant select, insert, update, delete on public.teams, public.team_members to authenticated, service_role;
do $$ begin
  begin alter publication supabase_realtime add table public.teams;        exception when others then null; end;
  begin alter publication supabase_realtime add table public.team_members; exception when others then null; end;
end $$;
