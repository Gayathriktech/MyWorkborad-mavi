-- =====================================================================
-- Reset MaVi Solution's Team & Access: keep ONLY the main admin.
-- Supabase → SQL Editor → New query → paste → Run.
--
-- Removes everyone else from MaVi Solution, their project access and any
-- waiting invitations. Their LOGINS are kept, so you can add them back later
-- with "Invite person" (they keep their old password).
-- Other companies are not touched.
-- =====================================================================
do $$
declare
  keep_email text := 'gayathrikannan1124@gmail.com';   -- the admin who stays
  t uuid;
  removed int;
begin
  select id into t from public.tenants where name = 'MaVi Solution';
  if t is null then
    raise exception 'No company named "MaVi Solution" found. Nothing was changed.';
  end if;
  if not exists (select 1 from public.profiles
                 where tenant_id = t and lower(email) = lower(keep_email) and role = 'admin') then
    raise exception '% is not an Admin in MaVi Solution. Nothing was changed.', keep_email;
  end if;

  delete from public.profiles where tenant_id = t and lower(email) <> lower(keep_email);
  get diagnostics removed = row_count;
  delete from public.invitations where tenant_id = t;

  raise notice 'Removed % people. Only % is left.', removed, keep_email;
end $$;

-- Check: should list only the admin.
select p.name, p.email, p.role
  from public.profiles p join public.tenants t on t.id = p.tenant_id
 where t.name = 'MaVi Solution';
