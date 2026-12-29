-- =====================================================================
-- 010 — Timesheet: daily Check in / Check out, leave requests and approvals.
-- Run once in Supabase: SQL Editor → paste → Run.
--
--   * Everyone presses Check in when they start and Check out when they finish.
--     The time comes from the server, so nobody can type a fake time.
--   * Leave: Casual / Sick / Earned (yearly balance) and Unpaid (no limit).
--     Only an Admin approves or rejects. Approved days reduce the balance.
--   * Who sees what: everyone sees their own; a Team Lead sees their team;
--     an Admin sees everyone and can correct attendance.
-- =====================================================================

-- ---------- Company rules (Admin can change them in Timesheet → Settings) ----
alter table public.tenants add column if not exists timezone        text    not null default 'Asia/Kolkata';
alter table public.tenants add column if not exists work_start      time    not null default '09:30';
alter table public.tenants add column if not exists grace_minutes   int     not null default 15;
alter table public.tenants add column if not exists full_day_hours  numeric not null default 8;
alter table public.tenants add column if not exists weekly_offs     int[]   not null default '{0}';  -- 0 = Sunday … 6 = Saturday
alter table public.tenants add column if not exists leave_casual    numeric not null default 12;
alter table public.tenants add column if not exists leave_sick      numeric not null default 6;
alter table public.tenants add column if not exists leave_earned    numeric not null default 12;

-- ---------- Attendance: one row per person per day -----------------------
create table if not exists public.attendance (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  work_date  date not null,
  check_in   timestamptz not null,
  check_out  timestamptz,
  note       text not null default '',
  edited_by  uuid references public.profiles(id) on delete set null,  -- set when an Admin corrects it
  created_at timestamptz not null default now(),
  unique (user_id, work_date)
);
create index if not exists attendance_tenant_date_idx on public.attendance(tenant_id, work_date);

-- ---------- Leave requests ------------------------------------------------
create table if not exists public.leave_requests (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references public.tenants(id) on delete cascade,
  user_id       uuid not null references public.profiles(id) on delete cascade,
  leave_type    text not null check (leave_type in ('casual','sick','earned','unpaid')),
  start_date    date not null,
  end_date      date not null,
  half_day      boolean not null default false,
  days          numeric not null,
  reason        text not null default '',
  status        text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  decided_by    uuid references public.profiles(id) on delete set null,
  decided_at    timestamptz,
  decision_note text not null default '',
  created_at    timestamptz not null default now(),
  check (end_date >= start_date)
);
create index if not exists leave_tenant_idx on public.leave_requests(tenant_id, start_date);

-- ---------- Helpers -------------------------------------------------------
-- Today's date in the company's time zone.
create or replace function public.company_today() returns date
language sql stable security definer set search_path = public as $$
  select (now() at time zone coalesce((select timezone from public.tenants where id = public.my_tenant()), 'Asia/Kolkata'))::date
$$;

-- Working days between two dates (weekly offs are not counted).
create or replace function public.working_days(t uuid, d1 date, d2 date) returns numeric
language sql stable security definer set search_path = public as $$
  select count(*)::numeric from generate_series(d1, d2, interval '1 day') g(d)
  where extract(dow from g.d)::int <> all (coalesce((select weekly_offs from public.tenants where id = t), '{0}'))
$$;

-- Approved leave days used this year, per type.
create or replace function public.leave_used(u uuid, kind text, yr int) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(days), 0) from public.leave_requests
  where user_id = u and leave_type = kind and status = 'approved' and extract(year from start_date)::int = yr
$$;

create or replace function public.leave_allowance(t uuid, kind text) returns numeric
language sql stable security definer set search_path = public as $$
  select case kind when 'casual' then leave_casual when 'sick' then leave_sick when 'earned' then leave_earned else null end
  from public.tenants where id = t
$$;

-- ---------- Check in / Check out (server time) ----------------------------
create or replace function public.check_in() returns public.attendance
language plpgsql security definer set search_path = public as $$
declare r public.attendance;
begin
  if public.my_tenant() is null then raise exception 'No company access'; end if;
  insert into public.attendance (tenant_id, user_id, work_date, check_in)
  values (public.my_tenant(), auth.uid(), public.company_today(), now())
  on conflict (user_id, work_date) do nothing
  returning * into r;
  if r.id is null then raise exception 'You have already checked in today'; end if;
  return r;
end $$;

create or replace function public.check_out() returns public.attendance
language plpgsql security definer set search_path = public as $$
declare r public.attendance;
begin
  update public.attendance set check_out = now()
  where user_id = auth.uid() and work_date = public.company_today() and check_out is null
  returning * into r;
  if r.id is null then raise exception 'Check in first (or you have already checked out today)'; end if;
  return r;
end $$;

-- ---------- Leave: apply, cancel, decide -----------------------------------
create or replace function public.apply_leave(kind text, d1 date, d2 date, half boolean, why text)
returns public.leave_requests
language plpgsql security definer set search_path = public as $$
declare
  t uuid := public.my_tenant();
  n numeric;
  allowed numeric;
  r public.leave_requests;
begin
  if t is null then raise exception 'No company access'; end if;
  if d2 < d1 then raise exception 'The end date must be on or after the start date'; end if;
  if half and d1 <> d2 then raise exception 'A half day must be a single date'; end if;
  if exists (select 1 from public.leave_requests where user_id = auth.uid() and status in ('pending','approved')
             and daterange(start_date, end_date, '[]') && daterange(d1, d2, '[]')) then
    raise exception 'You already have leave on some of these dates';
  end if;
  n := public.working_days(t, d1, d2);
  if n = 0 then raise exception 'These dates are all weekly offs'; end if;
  if half then n := 0.5; end if;
  allowed := public.leave_allowance(t, kind);
  if allowed is not null and public.leave_used(auth.uid(), kind, extract(year from d1)::int) + n > allowed then
    raise exception 'Not enough % leave left (% of % days used)', kind,
      public.leave_used(auth.uid(), kind, extract(year from d1)::int), allowed;
  end if;
  insert into public.leave_requests (tenant_id, user_id, leave_type, start_date, end_date, half_day, days, reason)
  values (t, auth.uid(), kind, d1, d2, half, n, coalesce(why, ''))
  returning * into r;
  return r;
end $$;

create or replace function public.cancel_leave(req uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.leave_requests set status = 'cancelled'
  where id = req and user_id = auth.uid() and status = 'pending';
  if not found then raise exception 'Only your own pending requests can be cancelled'; end if;
end $$;

create or replace function public.decide_leave(req uuid, approve boolean, note text) returns public.leave_requests
language plpgsql security definer set search_path = public as $$
declare r public.leave_requests; allowed numeric;
begin
  if not public.is_admin() then raise exception 'Only an Admin can approve or reject leave'; end if;
  select * into r from public.leave_requests where id = req and tenant_id = public.my_tenant() for update;
  if r.id is null then raise exception 'Request not found'; end if;
  if r.status <> 'pending' then raise exception 'This request was already %', r.status; end if;
  if approve then
    allowed := public.leave_allowance(r.tenant_id, r.leave_type);
    if allowed is not null and public.leave_used(r.user_id, r.leave_type, extract(year from r.start_date)::int) + r.days > allowed then
      raise exception 'Not enough % leave left for this person', r.leave_type;
    end if;
  end if;
  update public.leave_requests
     set status = case when approve then 'approved' else 'rejected' end,
         decided_by = auth.uid(), decided_at = now(), decision_note = coalesce(note, '')
   where id = req returning * into r;
  return r;
end $$;

-- ---------- Access rules ---------------------------------------------------
alter table public.attendance     enable row level security;
alter table public.leave_requests enable row level security;

drop policy if exists attendance_read on public.attendance;
create policy attendance_read on public.attendance for select
  using (tenant_id = public.my_tenant() and (user_id = auth.uid() or public.is_admin() or public.in_my_team(user_id)));
-- Only an Admin writes directly (corrections). Everyone else uses check_in() / check_out().
drop policy if exists attendance_admin_write on public.attendance;
create policy attendance_admin_write on public.attendance for all
  using (tenant_id = public.my_tenant() and public.is_admin())
  with check (tenant_id = public.my_tenant() and public.is_admin()
              and exists (select 1 from public.profiles p where p.id = user_id and p.tenant_id = public.my_tenant()));

drop policy if exists leave_read on public.leave_requests;
create policy leave_read on public.leave_requests for select
  using (tenant_id = public.my_tenant() and (user_id = auth.uid() or public.is_admin() or public.in_my_team(user_id)));
-- No direct writes: apply_leave(), cancel_leave() and decide_leave() do the checks.

grant select, insert, update, delete on public.attendance to authenticated, service_role;
revoke insert, update, delete on public.leave_requests from authenticated;
grant select on public.leave_requests to authenticated;
grant select, insert, update, delete on public.leave_requests to service_role;
grant execute on function public.check_in(), public.check_out(), public.company_today(),
  public.apply_leave(text, date, date, boolean, text), public.cancel_leave(uuid),
  public.decide_leave(uuid, boolean, text), public.working_days(uuid, date, date),
  public.leave_used(uuid, text, int), public.leave_allowance(uuid, text) to authenticated;

do $$ begin
  begin alter publication supabase_realtime add table public.attendance;     exception when others then null; end;
  begin alter publication supabase_realtime add table public.leave_requests; exception when others then null; end;
end $$;
