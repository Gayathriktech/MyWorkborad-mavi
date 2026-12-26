-- =====================================================================
-- Create a NEW company "MaVi Solution" with its first Admin.
-- Placibo and its data are NOT touched.
--
-- 1. Change the 2 values marked CHANGE (the admin's name and email).
--    Use an email that is NOT already used in Placibo: one email = one company.
-- 2. Supabase → SQL Editor → New query → paste → Run.
-- 3. Then create the login: Authentication → Users → Add user → Create new user,
--    same email, a password, tick "Auto Confirm User". They sign in as MaVi Admin.
-- =====================================================================
do $$
declare
  admin_email text := 'admin@mavisolution.com';   -- CHANGE: MaVi admin's email
  admin_name  text := 'MaVi Admin';               -- CHANGE: MaVi admin's name
  t uuid;
  u uuid;
begin
  if exists (select 1 from public.profiles where lower(email) = lower(admin_email)) then
    raise exception '% already belongs to a company (Placibo, or MaVi from an earlier run). Use a different email. Nothing was changed.', admin_email;
  end if;

  -- The company (re-running the script reuses it)
  select id into t from public.tenants where domain = 'mavisolution.com';
  if t is null then
    insert into public.tenants (name, domain, ticket_prefix, tagline)
    values ('MaVi Solution', 'mavisolution.com', 'MV', 'Tasks, meetings & notes for your team')
    returning id into t;
  end if;

  -- The admin's invitation
  insert into public.invitations (email, tenant_id, name, role)
  values (lower(admin_email), t, admin_name, 'admin')
  on conflict (email) do update set tenant_id = excluded.tenant_id, name = excluded.name, role = 'admin';

  -- If that login already exists (without a company), link it now.
  select id into u from auth.users where lower(email) = lower(admin_email);
  if u is not null then
    insert into public.profiles (id, tenant_id, name, email, role)
    values (u, t, admin_name, lower(admin_email), 'admin');
    delete from public.invitations where email = lower(admin_email);
    raise notice 'MaVi Solution created and % linked as Admin. They can sign in now.', admin_email;
  else
    raise notice 'MaVi Solution created. Now add the login for % in Authentication → Users.', admin_email;
  end if;
end $$;

-- Check: you should see both Placibo Technologies and MaVi Solution.
select tn.name, tn.domain,
       (select count(*) from public.profiles p where p.tenant_id = tn.id) as people,
       (select string_agg(i.email, ', ') from public.invitations i where i.tenant_id = tn.id) as waiting_invites
  from public.tenants tn order by tn.created_at;
