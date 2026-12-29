import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';

export type LeaveType = 'casual' | 'sick' | 'earned' | 'unpaid';
export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface Attendance {
  id: string;
  userId: string;
  workDate: string;   // YYYY-MM-DD
  checkIn: string;    // ISO time
  checkOut?: string;
  note: string;
  editedBy?: string;
}

export interface LeaveRequest {
  id: string;
  userId: string;
  type: LeaveType;
  startDate: string;
  endDate: string;
  halfDay: boolean;
  days: number;
  reason: string;
  status: LeaveStatus;
  decidedBy?: string;
  decidedAt?: string;
  decisionNote: string;
  createdAt: string;
}

export interface TimesheetRules {
  timezone: string;
  workStart: string;      // HH:MM
  graceMinutes: number;
  fullDayHours: number;
  weeklyOffs: number[];   // 0 = Sunday … 6 = Saturday
  allowance: Record<'casual' | 'sick' | 'earned', number>;
}

export const DEFAULT_RULES: TimesheetRules = {
  timezone: 'Asia/Kolkata', workStart: '09:30', graceMinutes: 15, fullDayHours: 8, weeklyOffs: [0],
  allowance: { casual: 12, sick: 6, earned: 12 },
};

export const LEAVE_LABEL: Record<LeaveType, string> = { casual: 'Casual', sick: 'Sick', earned: 'Earned', unpaid: 'Unpaid' };

const toAttendance = (r: any): Attendance => ({
  id: r.id, userId: r.user_id, workDate: r.work_date, checkIn: r.check_in, checkOut: r.check_out || undefined,
  note: r.note || '', editedBy: r.edited_by || undefined,
});
const toLeave = (r: any): LeaveRequest => ({
  id: r.id, userId: r.user_id, type: r.leave_type, startDate: r.start_date, endDate: r.end_date, halfDay: !!r.half_day,
  days: Number(r.days) || 0, reason: r.reason || '', status: r.status, decidedBy: r.decided_by || undefined,
  decidedAt: r.decided_at || undefined, decisionNote: r.decision_note || '', createdAt: r.created_at,
});

// ---------- Date helpers (company time zone) ----------------------------------
export const dateInZone = (d: Date, tz: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
export const timeInZone = (iso: string, tz: string) =>
  new Intl.DateTimeFormat('en-IN', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: true }).format(new Date(iso));
const minutesInZone = (iso: string, tz: string) => {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false })
    .format(new Date(iso)).split(':').map(Number);
  return (h % 24) * 60 + m;
};
export const hoursBetween = (a: string, b?: string) =>
  b ? Math.max(0, (Date.parse(b) - Date.parse(a)) / 3600000) : 0;
export const fmtHours = (h: number) => `${Math.floor(h)}h ${String(Math.round((h % 1) * 60)).padStart(2, '0')}m`;
export const dow = (ymd: string) => new Date(ymd + 'T00:00:00Z').getUTCDay();
export const datesOfMonth = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`);
};

// ---------- Day status ---------------------------------------------------------
export type DayStatus = 'present' | 'late' | 'half' | 'working' | 'no-checkout' | 'leave' | 'half-leave' | 'off' | 'absent' | 'future' | 'not-joined';

export const STATUS_STYLE: Record<DayStatus, { label: string; cls: string }> = {
  present:      { label: 'Present',       cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40' },
  late:         { label: 'Late',          cls: 'bg-amber-500/15 text-amber-300 border-amber-500/40' },
  half:         { label: 'Half day',      cls: 'bg-yellow-500/15 text-yellow-200 border-yellow-500/40' },
  working:      { label: 'Working now',   cls: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40' },
  'no-checkout':{ label: 'No check-out',  cls: 'bg-orange-500/15 text-orange-300 border-orange-500/40' },
  leave:        { label: 'On leave',      cls: 'bg-violet-500/15 text-violet-300 border-violet-500/40' },
  'half-leave': { label: 'Half-day leave',cls: 'bg-violet-500/15 text-violet-300 border-violet-500/40' },
  off:          { label: 'Weekly off',    cls: 'bg-slate-800 text-slate-400 border-slate-700' },
  absent:       { label: 'Absent',        cls: 'bg-rose-500/15 text-rose-300 border-rose-500/40' },
  future:       { label: '',              cls: 'border-transparent text-slate-600' },
  'not-joined': { label: '',              cls: 'border-transparent text-slate-600' },
};

export const dayStatus = (
  date: string, today: string, rules: TimesheetRules, row?: Attendance, leave?: LeaveRequest, joined?: string,
): { status: DayStatus; late: boolean; hours: number } => {
  const late = !!row && minutesInZone(row.checkIn, rules.timezone) >
    (Number(rules.workStart.slice(0, 2)) * 60 + Number(rules.workStart.slice(3, 5)) + rules.graceMinutes);
  const hours = row ? hoursBetween(row.checkIn, row.checkOut) : 0;
  if (row) {
    if (!row.checkOut) return { status: date === today ? 'working' : 'no-checkout', late, hours };
    if (leave?.halfDay) return { status: 'half-leave', late, hours };
    if (hours < rules.fullDayHours / 2) return { status: 'half', late, hours };
    return { status: late ? 'late' : 'present', late, hours };
  }
  if (leave) return { status: leave.halfDay ? 'half-leave' : 'leave', late: false, hours: 0 };
  if (joined && date < joined) return { status: 'not-joined', late: false, hours: 0 };
  if (date > today) return { status: 'future', late: false, hours: 0 };
  if (rules.weeklyOffs.includes(dow(date))) return { status: 'off', late: false, hours: 0 };
  if (date === today) return { status: 'future', late: false, hours: 0 }; // not checked in yet today
  return { status: 'absent', late: false, hours: 0 };
};

// Approved leave that covers a date.
export const leaveOn = (leaves: LeaveRequest[], userId: string, date: string) =>
  leaves.find(l => l.userId === userId && l.status === 'approved' && l.startDate <= date && l.endDate >= date);

// ---------- Data hook ------------------------------------------------------------
const errText = (e: any) => (e?.message || String(e)).replace(/^.*?ERROR:\s*/, '');

export function useTimesheet(tenantId: string | undefined, month: string) {
  const [rules, setRules] = useState<TimesheetRules>(DEFAULT_RULES);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [ready, setReady] = useState(false);
  const [missingSetup, setMissingSetup] = useState(false);

  const load = useCallback(async () => {
    if (!tenantId) return;
    const days = datesOfMonth(month);
    const year = month.slice(0, 4);
    const [t, a, l] = await Promise.all([
      supabase.from('tenants').select('timezone, work_start, grace_minutes, full_day_hours, weekly_offs, leave_casual, leave_sick, leave_earned').eq('id', tenantId).single(),
      supabase.from('attendance').select('*').gte('work_date', days[0]).lte('work_date', days[days.length - 1]).order('work_date'),
      // All pending requests, leave of the whole year (for balances), and anything overlapping this month.
      supabase.from('leave_requests').select('*').or(`status.eq.pending,and(start_date.gte.${year}-01-01,start_date.lte.${year}-12-31),and(start_date.lte.${days[days.length - 1]},end_date.gte.${days[0]})`).order('created_at', { ascending: false }),
    ]);
    if (a.error?.message?.includes('attendance') || t.error?.message?.includes('timezone')) { setMissingSetup(true); setReady(true); return; }
    if (t.data) {
      setRules({
        timezone: t.data.timezone || 'Asia/Kolkata',
        workStart: String(t.data.work_start || '09:30').slice(0, 5),
        graceMinutes: Number(t.data.grace_minutes ?? 15),
        fullDayHours: Number(t.data.full_day_hours ?? 8),
        weeklyOffs: t.data.weekly_offs || [0],
        allowance: { casual: Number(t.data.leave_casual ?? 12), sick: Number(t.data.leave_sick ?? 6), earned: Number(t.data.leave_earned ?? 12) },
      });
    }
    setAttendance((a.data || []).map(toAttendance));
    setLeaves((l.data || []).map(toLeave));
    setMissingSetup(false);
    setReady(true);
  }, [tenantId, month]);

  useEffect(() => { load(); }, [load]);

  // Live updates: someone checks in, a leave gets approved, …
  useEffect(() => {
    if (!tenantId) return;
    const ch = supabase.channel(`timesheet-${tenantId}-${month}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance' }, () => load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'leave_requests' }, () => load())
      .subscribe();
    const onLocal = () => load();
    window.addEventListener('mw-timesheet-changed', onLocal);
    return () => { supabase.removeChannel(ch); window.removeEventListener('mw-timesheet-changed', onLocal); };
  }, [tenantId, month, load]);

  const after = async (p: PromiseLike<{ error: any }>): Promise<string | null> => {
    const { error } = await p;
    if (error) return errText(error);
    window.dispatchEvent(new Event('mw-timesheet-changed'));
    await load();
    return null;
  };

  return {
    rules, attendance, leaves, ready, missingSetup, reload: load,
    checkIn: () => after(supabase.rpc('check_in')),
    checkOut: () => after(supabase.rpc('check_out')),
    applyLeave: (type: LeaveType, start: string, end: string, halfDay: boolean, reason: string) =>
      after(supabase.rpc('apply_leave', { kind: type, d1: start, d2: end, half: halfDay, why: reason })),
    cancelLeave: (id: string) => after(supabase.rpc('cancel_leave', { req: id })),
    decideLeave: (id: string, approve: boolean, note: string) =>
      after(supabase.rpc('decide_leave', { req: id, approve, note })),
    // Admin corrections
    saveAttendance: (row: { id?: string; tenantId: string; userId: string; workDate: string; checkIn: string; checkOut?: string; note: string; editedBy: string }) =>
      after(row.id
        ? supabase.from('attendance').update({ check_in: row.checkIn, check_out: row.checkOut || null, note: row.note, edited_by: row.editedBy }).eq('id', row.id)
        : supabase.from('attendance').insert({ tenant_id: row.tenantId, user_id: row.userId, work_date: row.workDate, check_in: row.checkIn, check_out: row.checkOut || null, note: row.note, edited_by: row.editedBy })),
    deleteAttendance: (id: string) => after(supabase.from('attendance').delete().eq('id', id)),
    saveRules: (r: TimesheetRules) => after(supabase.from('tenants').update({
      timezone: r.timezone, work_start: r.workStart, grace_minutes: r.graceMinutes, full_day_hours: r.fullDayHours,
      weekly_offs: r.weeklyOffs, leave_casual: r.allowance.casual, leave_sick: r.allowance.sick, leave_earned: r.allowance.earned,
    }).eq('id', tenantId!)),
  };
}

// Converts a date + "HH:MM" in the company time zone to an ISO timestamp.
export const zonedToIso = (date: string, hhmm: string, tz: string) => {
  const guess = new Date(`${date}T${hhmm}:00Z`);
  const shown = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
    .formatToParts(guess).reduce((acc: any, p) => ({ ...acc, [p.type]: p.value }), {});
  const asUtc = Date.UTC(+shown.year, +shown.month - 1, +shown.day, +shown.hour % 24, +shown.minute);
  return new Date(guess.getTime() - (asUtc - guess.getTime())).toISOString();
};
export const isoToZonedHHMM = (iso: string, tz: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)).replace(/^24/, '00');
