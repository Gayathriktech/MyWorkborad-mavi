-- =====================================================================
-- Create a NEW client company with its first Admin.
-- (Used for Placibo; reuse it for Rainbow Gate or any client.)
-- Other companies (MaVi Solution, …) are not touched.
--
-- 1. Change the values marked CHANGE.
--    The admin email must NOT already be in another company: one email = one company.
-- 2. Supabase → SQL Editor → New query → paste → Run.
-- 3. If the bottom message says "add the login": Authentication → Users → Add user →
--    Create new user, same email, a password, tick "Auto Confirm User".
-- 4. The admin signs in at the same My Workboard address and sees only their company.
-- =====================================================================
do $$
declare
  company_name  text := 'Placibo Technologies';    -- CHANGE: company name
  company_site  text := 'placibo.in';              -- CHANGE: company website (must be unique)
  task_prefix   text := 'PT';                      -- CHANGE: task numbers start with this, e.g. PT-1
  admin_name    text := 'Placibo Admin';           -- CHANGE: their admin's name
  admin_email   text := 'admin@placibo.in';        -- CHANGE: their admin's email
  t uuid;
  u uuid;
begin
  admin_email := lower(trim(admin_email));
  if exists (select 1 from public.profiles where lower(email) = admin_email) then
    raise exception '% already belongs to a company. Use a different email. Nothing was changed.', admin_email;
  end if;

  -- The company (running the script again reuses it)
  select id into t from public.tenants where domain = company_site;
  if t is null then
    insert into public.tenants (name, domain, ticket_prefix, tagline)
    values (company_name, company_site, upper(task_prefix), 'Tasks, meetings & notes for your team')
    returning id into t;
  end if;

  -- First admin
  insert into public.invitations (email, tenant_id, name, role)
  values (admin_email, t, admin_name, 'admin')
  on conflict (email) do update set tenant_id = excluded.tenant_id, name = excluded.name, role = 'admin';

  select id into u from auth.users where lower(email) = admin_email;
  if u is not null then
    -- The login already exists (e.g. someone removed from MaVi): link it now.
    insert into public.profiles (id, tenant_id, name, email, role) values (u, t, admin_name, admin_email, 'admin');
    delete from public.invitations where email = admin_email;
    raise notice '% created. % is its Admin and can sign in now with their existing password.', company_name, admin_email;
  else
    raise notice '% created. Now add the login for % in Authentication → Users → Add user.', company_name, admin_email;
  end if;
end $$;

-- Check: all companies, people and waiting invites.
select tn.name, tn.domain, tn.ticket_prefix,
       (select count(*) from public.profiles p where p.tenant_id = tn.id) as people,
       (select string_agg(i.email, ', ') from public.invitations i where i.tenant_id = tn.id) as waiting_invites
  from public.tenants tn order by tn.created_at;
