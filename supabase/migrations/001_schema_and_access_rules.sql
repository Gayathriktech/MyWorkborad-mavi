-- =====================================================================
-- My Workboard (MaVi) — database schema + role-based access rules
-- Run once in Supabase: Dashboard → SQL Editor → paste → Run.
--
-- Roles
--   admin : sees and manages everything in their organization
--   lead  : sees everything in projects they lead or belong to,
--           manages tasks/sprints/meetings in projects they lead
--   user  : sees tasks assigned to them + tasks in projects they belong to,
--           meetings they attend or organized, and the team list (names only)
--
-- The rules are enforced by the database (Row Level Security), so a user
-- cannot read hidden data even by calling the API directly.
-- =====================================================================


-- ---------- Tables ----------------------------------------------------

create table public.tenants (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  domain        text not null unique,
  primary_color text not null default '#4f46e5',
  accent_color  text not null default '#06b6d4',
  tagline       text not null default '',
  ticket_prefix text not null default 'MV',
  logo_url      text,
  created_at    timestamptz not null default now()
);

create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  name        text not null,
  email       text not null,
  role        text not null default 'user' check (role in ('admin','lead','user')),
  department  text not null default '',
  title       text not null default '',
  phone       text,
  avatar_url  text,
  weekly_hours int not null default 40,
  created_at  timestamptz not null default now()
);

-- Admin adds a row here (via the invite function); the profile is created
-- from it when the invited person accepts. Nobody can pick their own role.
create table public.invitations (
  email       text primary key,
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  name        text not null,
  role        text not null default 'user' check (role in ('admin','lead','user')),
  department  text not null default '',
  title       text not null default '',
  invited_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);

create table public.projects (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  key         text not null,
  name        text not null,
  description text not null default '',
  client_name text,
  lead_id     uuid references public.profiles(id) on delete set null,
  color       text not null default '#4f46e5',
  status      text not null default 'active' check (status in ('active','archived','planning')),
  created_at  timestamptz not null default now()
);

create table public.project_members (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  primary key (project_id, user_id)
);

create table public.sprints (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  name       text not null,
  goal       text not null default '',
  start_date date not null,
  end_date   date not null,
  status     text not null default 'planning' check (status in ('planning','active','completed'))
);

create table public.tasks (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants(id) on delete cascade,
  project_id   uuid not null references public.projects(id) on delete cascade,
  key          text not null,
  title        text not null,
  description  text not null default '',
  status       text not null default 'todo'
               check (status in ('backlog','todo','in_progress','review','done','blocked')),
  priority     text not null default 'medium' check (priority in ('low','medium','high','urgent')),
  assignee_id  uuid references public.profiles(id) on delete set null,
  reporter_id  uuid references public.profiles(id) on delete set null,
  story_points int not null default 0,
  sprint_id    uuid references public.sprints(id) on delete set null,
  tags         text[] not null default '{}',
  due_date     date,
  subtasks     jsonb not null default '[]',
  comments     jsonb not null default '[]',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table public.meetings (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null references public.tenants(id) on delete cascade,
  project_id       uuid references public.projects(id) on delete set null,
  organizer_id     uuid references public.profiles(id) on delete set null,
  title            text not null,
  starts_at        timestamptz not null,
  duration_minutes int not null default 30,
  location         text not null default '',
  meeting_type     text not null default 'general',
  client_name      text not null default '',
  agenda           text not null default '',
  discussion       text not null default '',
  decisions        text[] not null default '{}',
  action_items     jsonb not null default '[]',
  tags             text[] not null default '{}',
  created_at       timestamptz not null default now()
);

create table public.meeting_attendees (
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  primary key (meeting_id, user_id)
);

create index on public.profiles(tenant_id);
create index on public.projects(tenant_id);
create index on public.tasks(project_id);
create index on public.tasks(assignee_id);
create index on public.meetings(tenant_id);
create index on public.meeting_attendees(user_id);

-- ---------- Helper functions (bypass RLS internally, avoid recursion) --

create or replace function public.my_tenant() returns uuid
language sql stable security definer set search_path = public as $$
  select tenant_id from public.profiles where id = auth.uid()
$$;

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.is_project_member(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.project_members where project_id = p and user_id = auth.uid())
      or exists (select 1 from public.projects where id = p and lead_id = auth.uid())
$$;

create or replace function public.leads_project(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.projects
                 where id = p and lead_id = auth.uid() and public.my_role() in ('lead','admin'))
$$;

create or replace function public.attends_meeting(m uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.meeting_attendees where meeting_id = m and user_id = auth.uid())
$$;

-- ---------- Turn on Row Level Security --------------------------------

alter table public.tenants           enable row level security;
alter table public.profiles          enable row level security;
alter table public.invitations       enable row level security;
alter table public.projects          enable row level security;
alter table public.project_members   enable row level security;
alter table public.sprints           enable row level security;
alter table public.tasks             enable row level security;
alter table public.meetings          enable row level security;
alter table public.meeting_attendees enable row level security;

-- Tenants: everyone reads their own org (for branding); only admin edits.
create policy tenant_read   on public.tenants for select using (id = public.my_tenant());
create policy tenant_update on public.tenants for update using (id = public.my_tenant() and public.is_admin());

-- Profiles: full row only for yourself or an admin.
-- Everyone else gets names only through the team_directory view below.
create policy profile_read on public.profiles for select
  using (id = auth.uid() or (tenant_id = public.my_tenant() and public.is_admin()));
create policy profile_update on public.profiles for update
  using (id = auth.uid() or (tenant_id = public.my_tenant() and public.is_admin()));
create policy profile_delete on public.profiles for delete
  using (tenant_id = public.my_tenant() and public.is_admin() and id <> auth.uid());

-- Invitations: admin only.
create policy invite_all on public.invitations for all
  using (tenant_id = public.my_tenant() and public.is_admin())
  with check (tenant_id = public.my_tenant() and public.is_admin());

-- Projects: admin sees all; others see projects they belong to / lead.
create policy project_read on public.projects for select
  using (tenant_id = public.my_tenant() and (public.is_admin() or public.is_project_member(id)));
create policy project_write on public.projects for all
  using (tenant_id = public.my_tenant() and (public.is_admin() or public.leads_project(id)))
  with check (tenant_id = public.my_tenant() and (public.is_admin() or public.my_role() = 'lead'));

create policy member_read on public.project_members for select
  using (public.is_admin() or public.is_project_member(project_id));
create policy member_write on public.project_members for all
  using ((public.is_admin() and exists (select 1 from public.projects p where p.id = project_id and p.tenant_id = public.my_tenant()))
         or public.leads_project(project_id))
  with check ((public.is_admin() and exists (select 1 from public.projects p where p.id = project_id and p.tenant_id = public.my_tenant()))
         or public.leads_project(project_id));

-- Sprints: visible to project members; managed by admin / project lead.
create policy sprint_read on public.sprints for select
  using (tenant_id = public.my_tenant() and (public.is_admin() or public.is_project_member(project_id)));
create policy sprint_write on public.sprints for all
  using (tenant_id = public.my_tenant() and (public.is_admin() or public.leads_project(project_id)))
  with check (tenant_id = public.my_tenant() and (public.is_admin() or public.leads_project(project_id)));

-- Tasks
create policy task_read on public.tasks for select
  using (tenant_id = public.my_tenant() and (
           public.is_admin()
        or assignee_id = auth.uid()
        or public.is_project_member(project_id)));
create policy task_insert on public.tasks for insert
  with check (tenant_id = public.my_tenant() and (public.is_admin() or public.is_project_member(project_id)));
create policy task_update on public.tasks for update
  using (tenant_id = public.my_tenant() and (
           public.is_admin() or public.leads_project(project_id)
        or assignee_id = auth.uid() or reporter_id = auth.uid()))
  with check (tenant_id = public.my_tenant());
create policy task_delete on public.tasks for delete
  using (tenant_id = public.my_tenant() and (public.is_admin() or public.leads_project(project_id)));

-- Meetings: admin sees all; lead sees meetings of projects they lead;
-- everyone sees meetings they organized or were invited to.
create policy meeting_read on public.meetings for select
  using (tenant_id = public.my_tenant() and (
           public.is_admin()
        or organizer_id = auth.uid()
        or public.attends_meeting(id)
        or (project_id is not null and public.leads_project(project_id))));
create policy meeting_insert on public.meetings for insert
  with check (tenant_id = public.my_tenant() and organizer_id = auth.uid());
create policy meeting_update on public.meetings for update
  using (tenant_id = public.my_tenant() and (public.is_admin() or organizer_id = auth.uid()))
  with check (tenant_id = public.my_tenant());
create policy meeting_delete on public.meetings for delete
  using (tenant_id = public.my_tenant() and (public.is_admin() or organizer_id = auth.uid()));

create policy attendee_read on public.meeting_attendees for select
  using (exists (select 1 from public.meetings m where m.id = meeting_id));  -- visible if meeting is visible
create policy attendee_write on public.meeting_attendees for all
  using (exists (select 1 from public.meetings m where m.id = meeting_id
                 and (public.is_admin() or m.organizer_id = auth.uid())))
  with check (exists (select 1 from public.meetings m where m.id = meeting_id
                 and (public.is_admin() or m.organizer_id = auth.uid())));

-- ---------- Team list: names only, for everyone in the org ------------

create or replace view public.team_directory
with (security_barrier = true) as
  select id, name, title, department, avatar_url, role
  from public.profiles
  where tenant_id = public.my_tenant();
grant select on public.team_directory to authenticated;

-- ---------- Guard rails -----------------------------------------------

-- Users can edit their own name/phone etc. but never their role or org.
create or replace function public.protect_profile_fields() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.role is distinct from old.role or new.tenant_id is distinct from old.tenant_id
      or new.email is distinct from old.email)
     and not public.is_admin() then
    raise exception 'Only an admin can change role, organization or email';
  end if;
  if new.tenant_id is distinct from old.tenant_id then
    raise exception 'Organization cannot be changed';
  end if;
  return new;
end $$;
create trigger profiles_protect before update on public.profiles
  for each row execute function public.protect_profile_fields();

-- Assignee/user may update status, subtasks, comments; only admin/lead
-- may reassign, move project, or change points.
create or replace function public.protect_task_fields() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.leads_project(old.project_id)) then
    if new.assignee_id is distinct from old.assignee_id
       or new.project_id  is distinct from old.project_id
       or new.reporter_id is distinct from old.reporter_id
       or new.tenant_id   is distinct from old.tenant_id then
      raise exception 'Only an admin or the project lead can reassign or move tasks';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger tasks_protect before update on public.tasks
  for each row execute function public.protect_task_fields();

-- When an invited person signs in for the first time, create their profile
-- from the invitation (role/org come from the admin, not from the user).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare inv public.invitations;
begin
  select * into inv from public.invitations where lower(email) = lower(new.email);
  if inv.email is null then
    return new;  -- no invitation: no profile, so they can see nothing
  end if;
  insert into public.profiles (id, tenant_id, name, email, role, department, title)
  values (new.id, inv.tenant_id, inv.name, new.email, inv.role, inv.department, inv.title);
  delete from public.invitations where email = inv.email;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
grant select on public.team_directory to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
