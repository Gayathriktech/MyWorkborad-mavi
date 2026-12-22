-- =====================================================================
-- If someone already had a login when the admin invited them, the
-- "new user" trigger doesn't run, so no profile is created. This lets the
-- app create it from the pending invitation the next time they sign in.
-- =====================================================================
create or replace function public.claim_invitation() returns boolean
language plpgsql security definer set search_path = public as $$
declare inv public.invitations; my_email text;
begin
  select email into my_email from auth.users where id = auth.uid();
  if my_email is null then return false; end if;
  if exists (select 1 from public.profiles where id = auth.uid()) then return true; end if;
  select * into inv from public.invitations where lower(email) = lower(my_email);
  if inv.email is null then return false; end if;
  insert into public.profiles (id, tenant_id, name, email, role, department, title)
  values (auth.uid(), inv.tenant_id, inv.name, my_email, inv.role, inv.department, inv.title);
  delete from public.invitations where email = inv.email;
  return true;
end $$;
grant execute on function public.claim_invitation() to authenticated;

-- Link anyone who is already waiting (login exists + invitation exists).
insert into public.profiles (id, tenant_id, name, email, role, department, title)
select u.id, i.tenant_id, i.name, u.email, i.role, i.department, i.title
from public.invitations i join auth.users u on lower(u.email) = lower(i.email)
on conflict (id) do nothing;
delete from public.invitations i using public.profiles p where lower(p.email) = lower(i.email);
