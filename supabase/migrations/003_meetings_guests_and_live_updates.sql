-- =====================================================================
-- My Workboard — small additions (run once in Supabase → SQL Editor)
-- =====================================================================

-- Outside guests (e.g. a client) and a contact for the meeting record.
alter table public.meetings add column if not exists guests text[] not null default '{}';
alter table public.meetings add column if not exists client_contact text;

-- Live updates: when someone changes a task or meeting, other people's
-- screens refresh. Row Level Security still decides who receives what.
do $$
begin
  begin alter publication supabase_realtime add table public.tasks;           exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.meetings;        exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.project_members; exception when duplicate_object then null; end;
end $$;
