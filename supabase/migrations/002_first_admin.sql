-- =====================================================================
-- Create your organization and the first Admin.
-- 1. Change the 3 values marked CHANGE below.
-- 2. Run this in Supabase → SQL Editor.
-- 3. Then: Authentication → Users → "Invite user" with the same email.
--    When that person accepts the email, they become the Admin.
-- =====================================================================
with org as (
  insert into public.tenants (name, domain, ticket_prefix, tagline)
  values ('MaVi Solution',            -- CHANGE: organization name
          'mavisolution.com',         -- CHANGE: organization email domain
          'MV',
          'Tasks, meetings & notes for your team')
  returning id
)
insert into public.invitations (email, tenant_id, name, role)
select 'admin@mavisolution.com',      -- CHANGE: the admin's real email
       org.id, 'Admin', 'admin'
from org;
