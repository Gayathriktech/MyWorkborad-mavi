-- =====================================================================
-- Let signed-in people use the tables through the app.
-- Newer Supabase projects don't always grant this automatically.
-- Row Level Security (from 001) still decides which ROWS each person sees.
-- =====================================================================
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
grant select on public.team_directory to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;

-- The invite function runs on Supabase's servers with the service role; it needs the tables too.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
