import React, { useEffect, useState } from 'react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useConfirm } from '../common/ConfirmDialog';
import {
  useTimesheet, dateInZone, timeInZone, fmtHours, datesOfMonth, dayStatus, leaveOn, STATUS_STYLE,
  LEAVE_LABEL, LeaveType, LeaveRequest, Attendance, TimesheetRules, zonedToIso, isoToZonedHHMM, hoursBetween,
} from '../../lib/timesheet';
import { Clock, LogIn, LogOut, CalendarDays, CheckCircle2, XCircle, Users, Settings2, Download, Pencil, Plane } from 'lucide-react';

type Tab = 'mine' | 'leave' | 'team' | 'approvals' | 'settings';
const field = 'w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white';
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const Badge: React.FC<{ s: keyof typeof STATUS_STYLE; extra?: string }> = ({ s, extra }) =>
  STATUS_STYLE[s].label ? (
    <span className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded-md border ${STATUS_STYLE[s].cls}`}>
      {STATUS_STYLE[s].label}{extra ? ` · ${extra}` : ''}
    </span>
  ) : <span className="text-slate-600">—</span>;

const LeaveBadge: React.FC<{ s: LeaveRequest['status'] }> = ({ s }) => {
  const cls = s === 'approved' ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
    : s === 'pending' ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
    : s === 'rejected' ? 'bg-rose-500/15 text-rose-300 border-rose-500/40' : 'bg-slate-800 text-slate-400 border-slate-700';
  return <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border capitalize ${cls}`}>{s}</span>;
};

export const TimesheetView: React.FC = () => {
  const { activeTenant, currentUser, tenantUsers, isAdmin, teams, showToast } = useWorkspace();
  const confirmDialog = useConfirm();
  const [tab, setTab] = useState<Tab>('mine');
  const [month, setMonth] = useState(() => dateInZone(new Date(), 'Asia/Kolkata').slice(0, 7));
  const ts = useTimesheet(activeTenant.id, month);
  const { rules } = ts;
  const today = dateInZone(new Date(), rules.timezone);
  const me = currentUser!;

  // Live clock for "working now"
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 30000); return () => clearInterval(t); }, []);

  // Who I can see: admin everyone, a Team Lead their team members, everyone themselves.
  const myTeamIds = new Set(teams.filter(t => t.leadId === me.id).flatMap(t => t.memberIds));
  const people = isAdmin ? tenantUsers : tenantUsers.filter(u => myTeamIds.has(u.id) && u.id !== me.id);
  const canSeeTeam = isAdmin || people.length > 0;
  const nameOf = (id?: string) => tenantUsers.find(u => u.id === id)?.name || 'Someone';
  const days = datesOfMonth(month);
  const pending = ts.leaves.filter(l => l.status === 'pending');

  const result = async (p: Promise<string | null>, ok: string) => {
    const err = await p;
    showToast(err ? err : ok);
    return !err;
  };

  if (ts.ready && ts.missingSetup) {
    return (
      <div className="flex-1 p-6 bg-slate-950">
        <div className="max-w-xl p-5 rounded-2xl bg-amber-950/30 border border-amber-700/50 text-sm text-amber-100">
          The timesheet isn't set up in the database yet. Run <b>010_timesheet.sql</b> in Supabase → SQL Editor, then refresh this page.
        </div>
      </div>
    );
  }

  // ---------- My today card ----------
  const myToday = ts.attendance.find(a => a.userId === me.id && a.workDate === today);
  const myTodayLeave = leaveOn(ts.leaves, me.id, today);

  const tabs: { id: Tab; label: string; icon: React.ReactNode; show: boolean; count?: number }[] = [
    { id: 'mine', label: 'My attendance', icon: <Clock size={14} />, show: true },
    { id: 'leave', label: 'Leave', icon: <Plane size={14} />, show: true },
    { id: 'team', label: isAdmin ? 'Everyone' : 'My team', icon: <Users size={14} />, show: canSeeTeam },
    { id: 'approvals', label: 'Leave approvals', icon: <CheckCircle2 size={14} />, show: isAdmin, count: pending.length },
    { id: 'settings', label: 'Rules', icon: <Settings2 size={14} />, show: isAdmin },
  ];

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-slate-950">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
            <CalendarDays size={22} className="text-cyan-400" /> Timesheet
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Check in when you start, check out when you finish. Office time {rules.workStart} (late after {rules.graceMinutes} min), full day {rules.fullDayHours} h.
          </p>
        </div>
        <TodayCard row={myToday} leave={myTodayLeave} rules={rules} onIn={() => result(ts.checkIn(), 'Checked in. Have a good day!')}
          onOut={async () => {
            const ok = await confirmDialog({ title: 'Check out now?', message: 'You can only check out once a day.', confirmLabel: 'Check out' });
            if (ok) await result(ts.checkOut(), 'Checked out. See you tomorrow!');
          }} />
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3">
        {tabs.filter(t => t.show).map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${tab === t.id ? 'bg-indigo-600 text-white border-indigo-500' : 'bg-slate-900 text-slate-300 border-slate-800 hover:bg-slate-800'}`}>
            {t.icon}{t.label}
            {!!t.count && <span className="ml-1 px-1.5 rounded-full bg-amber-500 text-slate-950 text-[10px]">{t.count}</span>}
          </button>
        ))}
        {(tab === 'mine' || tab === 'team') && (
          <input type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)}
            className="ml-auto px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white [color-scheme:dark]" />
        )}
      </div>

      {!ts.ready ? <p className="text-xs text-slate-400">Loading…</p> : (
        <>
          {tab === 'mine' && <MonthTable userId={me.id} joined={me.joinedAt} days={days} today={today} ts={ts} />}
          {tab === 'leave' && <LeavePanel ts={ts} userId={me.id} result={result} confirmDialog={confirmDialog} />}
          {tab === 'team' && canSeeTeam && (
            <TeamPanel people={people} days={days} today={today} ts={ts} isAdmin={isAdmin} nameOf={nameOf}
              tenantId={activeTenant.id} meId={me.id} result={result} confirmDialog={confirmDialog} month={month} />
          )}
          {tab === 'approvals' && isAdmin && <ApprovalsPanel ts={ts} nameOf={nameOf} result={result} />}
          {tab === 'settings' && isAdmin && <RulesPanel rules={rules} onSave={r => result(ts.saveRules(r), 'Timesheet rules saved')} />}
        </>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------------
const TodayCard: React.FC<{ row?: Attendance; leave?: LeaveRequest; rules: TimesheetRules; onIn: () => void; onOut: () => void }> =
  ({ row, leave, rules, onIn, onOut }) => {
    const [busy, setBusy] = useState(false);
    const run = async (f: () => void | Promise<any>) => { setBusy(true); await f(); setBusy(false); };
    return (
      <div className="flex items-center gap-4 p-3 pr-4 rounded-2xl bg-slate-900 border border-slate-800">
        <div className="text-xs">
          <div className="text-slate-400">Today</div>
          {row ? (
            <div className="text-white font-semibold">
              In {timeInZone(row.checkIn, rules.timezone)}
              {row.checkOut ? ` · Out ${timeInZone(row.checkOut, rules.timezone)} · ${fmtHours(hoursBetween(row.checkIn, row.checkOut))}`
                : ` · ${fmtHours(hoursBetween(row.checkIn, new Date().toISOString()))} so far`}
            </div>
          ) : leave ? (
            <div className="text-violet-300 font-semibold">{leave.halfDay ? 'Half-day leave' : 'On leave'} ({LEAVE_LABEL[leave.type]})</div>
          ) : (
            <div className="text-slate-300 font-semibold">Not checked in yet</div>
          )}
        </div>
        {!row && (
          <button disabled={busy} onClick={() => run(onIn)} className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60">
            <LogIn size={14} /> Check in
          </button>
        )}
        {row && !row.checkOut && (
          <button disabled={busy} onClick={() => run(onOut)} className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-500 disabled:opacity-60">
            <LogOut size={14} /> Check out
          </button>
        )}
        {row?.checkOut && <span className="text-[11px] text-emerald-300 font-semibold">Day complete ✓</span>}
      </div>
    );
  };

// ---------------------------------------------------------------------------------
type TS = ReturnType<typeof useTimesheet>;

const summarize = (userId: string, joined: string | undefined, days: string[], today: string, ts: TS) => {
  const out = { present: 0, late: 0, half: 0, leave: 0, absent: 0, noCheckout: 0, hours: 0 };
  days.forEach(d => {
    const row = ts.attendance.find(a => a.userId === userId && a.workDate === d);
    const st = dayStatus(d, today, ts.rules, row, leaveOn(ts.leaves, userId, d), joined);
    out.hours += st.hours;
    if (st.late) out.late++;
    if (st.status === 'present' || st.status === 'late' || st.status === 'working') out.present++;
    if (st.status === 'half') out.half++;
    if (st.status === 'leave') out.leave++;
    if (st.status === 'half-leave') { out.leave += 0.5; out.present += row ? 0.5 : 0; }
    if (st.status === 'absent') out.absent++;
    if (st.status === 'no-checkout') out.noCheckout++;
  });
  return out;
};

const MonthTable: React.FC<{ userId: string; joined?: string; days: string[]; today: string; ts: TS }> = ({ userId, joined, days, today, ts }) => {
  const sum = summarize(userId, joined, days, today, ts);
  const chips: [string, string | number, string][] = [
    ['Present', sum.present, 'text-emerald-300'], ['Late', sum.late, 'text-amber-300'], ['Half days', sum.half, 'text-yellow-200'],
    ['Leave', sum.leave, 'text-violet-300'], ['Absent', sum.absent, 'text-rose-300'], ['Total hours', fmtHours(sum.hours), 'text-cyan-300'],
  ];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 md:grid-cols-6 gap-3">
        {chips.map(([l, v, c]) => (
          <div key={l} className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
            <div className="text-[10px] uppercase tracking-wider text-slate-500">{l}</div>
            <div className={`text-lg font-bold ${c}`}>{v}</div>
          </div>
        ))}
      </div>
      <div className="overflow-x-auto rounded-2xl border border-slate-800">
        <table className="w-full text-xs">
          <thead className="bg-slate-900 text-slate-400">
            <tr>{['Date', 'Check in', 'Check out', 'Hours', 'Status', 'Note'].map(h => <th key={h} className="text-left px-3 py-2 font-semibold">{h}</th>)}</tr>
          </thead>
          <tbody>
            {days.map(d => {
              const row = ts.attendance.find(a => a.userId === userId && a.workDate === d);
              const lv = leaveOn(ts.leaves, userId, d);
              const st = dayStatus(d, today, ts.rules, row, lv, joined);
              return (
                <tr key={d} className={`border-t border-slate-800 ${d === today ? 'bg-indigo-950/30' : ''}`}>
                  <td className="px-3 py-1.5 text-slate-300 whitespace-nowrap">{d.slice(8)} {DAY_NAMES[new Date(d + 'T00:00:00Z').getUTCDay()]}</td>
                  <td className="px-3 py-1.5 text-white">{row ? timeInZone(row.checkIn, ts.rules.timezone) : '—'}</td>
                  <td className="px-3 py-1.5 text-white">{row?.checkOut ? timeInZone(row.checkOut, ts.rules.timezone) : '—'}</td>
                  <td className="px-3 py-1.5 font-mono text-slate-300">{row?.checkOut ? fmtHours(st.hours) : '—'}</td>
                  <td className="px-3 py-1.5"><Badge s={st.status} extra={st.late && st.status !== 'late' ? 'late' : lv ? LEAVE_LABEL[lv.type] : undefined} /></td>
                  <td className="px-3 py-1.5 text-slate-500">{row?.note}{row?.editedBy ? ' (corrected by admin)' : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------------
const LeavePanel: React.FC<{ ts: TS; userId: string; result: (p: Promise<string | null>, ok: string) => Promise<boolean>; confirmDialog: ReturnType<typeof useConfirm> }> =
  ({ ts, userId, result, confirmDialog }) => {
    const [type, setType] = useState<LeaveType>('casual');
    const [start, setStart] = useState('');
    const [end, setEnd] = useState('');
    const [half, setHalf] = useState(false);
    const [reason, setReason] = useState('');
    const mine = ts.leaves.filter(l => l.userId === userId);
    const year = new Date().getFullYear().toString();
    const used = (k: LeaveType) => mine.filter(l => l.type === k && l.status === 'approved' && l.startDate.startsWith(year)).reduce((s, l) => s + l.days, 0);
    const waiting = (k: LeaveType) => mine.filter(l => l.type === k && l.status === 'pending').reduce((s, l) => s + l.days, 0);

    const submit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!start) return;
      const ok = await result(ts.applyLeave(type, start, half ? start : (end || start), half, reason.trim()), 'Leave request sent to the Admin');
      if (ok) { setStart(''); setEnd(''); setHalf(false); setReason(''); }
    };

    return (
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {(['casual', 'sick', 'earned', 'unpaid'] as LeaveType[]).map(k => {
              const total = k === 'unpaid' ? null : ts.rules.allowance[k];
              return (
                <div key={k} className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                  <div className="text-[10px] uppercase tracking-wider text-slate-500">{LEAVE_LABEL[k]}</div>
                  <div className="text-lg font-bold text-white">{total === null ? used(k) : total - used(k)}<span className="text-xs text-slate-400 font-normal">{total === null ? ' used' : ` / ${total} left`}</span></div>
                  {waiting(k) > 0 && <div className="text-[10px] text-amber-300">{waiting(k)} waiting for approval</div>}
                </div>
              );
            })}
          </div>
          <form onSubmit={submit} className="p-5 rounded-2xl bg-slate-900 border border-slate-700 space-y-3">
            <h3 className="text-sm font-bold text-white">Apply for leave</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Type</label>
                <select value={type} onChange={e => setType(e.target.value as LeaveType)} className={field}>
                  {(['casual', 'sick', 'earned', 'unpaid'] as LeaveType[]).map(k => <option key={k} value={k}>{LEAVE_LABEL[k]} leave</option>)}
                </select>
              </div>
              <label className="flex items-end gap-2 text-xs text-white pb-1.5">
                <input type="checkbox" checked={half} onChange={e => setHalf(e.target.checked)} className="accent-indigo-500 w-4 h-4" /> Half day
              </label>
              <div>
                <label className="block text-xs text-slate-400 mb-1">{half ? 'Date' : 'From'}</label>
                <input type="date" required value={start} onChange={e => { setStart(e.target.value); if (!end || end < e.target.value) setEnd(e.target.value); }} className={`${field} [color-scheme:dark]`} />
              </div>
              {!half && (
                <div>
                  <label className="block text-xs text-slate-400 mb-1">To</label>
                  <input type="date" required value={end} min={start} onChange={e => setEnd(e.target.value)} className={`${field} [color-scheme:dark]`} />
                </div>
              )}
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Reason</label>
              <textarea value={reason} onChange={e => setReason(e.target.value)} rows={2} placeholder="e.g. Family function" className={field} />
            </div>
            <p className="text-[10px] text-slate-500">Weekly offs aren't counted. The Admin approves or rejects; you'll see the result below.</p>
            <div className="flex justify-end">
              <button className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500">Send request</button>
            </div>
          </form>
        </div>
        <div className="space-y-2">
          <h3 className="text-sm font-bold text-white">My requests</h3>
          {mine.length === 0 ? <p className="text-xs text-slate-400">No leave requests yet.</p> : mine.map(l => (
            <div key={l.id} className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 flex items-start justify-between gap-3">
              <div className="text-xs min-w-0">
                <div className="text-white font-semibold">{LEAVE_LABEL[l.type]} · {l.startDate}{l.endDate !== l.startDate ? ` → ${l.endDate}` : ''} · {l.days} day{l.days === 1 ? '' : 's'}{l.halfDay ? ' (half)' : ''}</div>
                {l.reason && <div className="text-slate-400 truncate">{l.reason}</div>}
                {l.decisionNote && <div className="text-slate-500">Admin: {l.decisionNote}</div>}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <LeaveBadge s={l.status} />
                {l.status === 'pending' && (
                  <button className="text-[11px] text-slate-400 hover:text-white" onClick={async () => {
                    if (await confirmDialog({ title: 'Cancel this request?', message: `${LEAVE_LABEL[l.type]} leave from ${l.startDate}.`, confirmLabel: 'Cancel request', danger: true }))
                      await result(ts.cancelLeave(l.id), 'Request cancelled');
                  }}>Cancel</button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

// ---------------------------------------------------------------------------------
const TeamPanel: React.FC<{
  people: ReturnType<typeof useWorkspace>['tenantUsers']; days: string[]; today: string; ts: TS; isAdmin: boolean; month: string;
  nameOf: (id?: string) => string; tenantId: string; meId: string;
  result: (p: Promise<string | null>, ok: string) => Promise<boolean>; confirmDialog: ReturnType<typeof useConfirm>;
}> = ({ people, days, today, ts, isAdmin, nameOf, tenantId, meId, result, confirmDialog, month }) => {
  const [view, setView] = useState<'day' | 'month'>('day');
  const [date, setDate] = useState(days.includes(today) ? today : days[0]);
  const [edit, setEdit] = useState<{ userId: string; id?: string; inT: string; outT: string; note: string } | null>(null);
  useEffect(() => { if (!days.includes(date)) setDate(days.includes(today) ? today : days[0]); }, [days, date, today]);
  const tz = ts.rules.timezone;

  const exportCsv = () => {
    const header = ['Name', 'Email', 'Present', 'Late', 'Half days', 'Leave', 'Absent', 'No check-out', 'Total hours'];
    const rows = people.map(u => {
      const s = summarize(u.id, u.joinedAt, days, today, ts);
      return [u.name, u.email, s.present, s.late, s.half, s.leave, s.absent, s.noCheckout, s.hours.toFixed(2)];
    });
    const logRows = ts.attendance.filter(a => people.some(p => p.id === a.userId)).map(a =>
      [nameOf(a.userId), a.workDate, timeInZone(a.checkIn, tz), a.checkOut ? timeInZone(a.checkOut, tz) : '', hoursBetween(a.checkIn, a.checkOut).toFixed(2), a.note]);
    const csv = [header, ...rows, [], ['Daily log'], ['Name', 'Date', 'Check in', 'Check out', 'Hours', 'Note'], ...logRows]
      .map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `timesheet-${month}.csv`;
    a.click();
  };

  const saveEdit = async () => {
    if (!edit || !edit.inT) return;
    const ok = await result(ts.saveAttendance({
      id: edit.id, tenantId, userId: edit.userId, workDate: date,
      checkIn: zonedToIso(date, edit.inT, tz), checkOut: edit.outT ? zonedToIso(date, edit.outT, tz) : undefined,
      note: edit.note, editedBy: meId,
    }), 'Attendance corrected');
    if (ok) setEdit(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {(['day', 'month'] as const).map(v => (
          <button key={v} onClick={() => setView(v)} className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${view === v ? 'bg-slate-700 text-white border-slate-600' : 'bg-slate-900 text-slate-400 border-slate-800'}`}>
            {v === 'day' ? 'Day view' : 'Month summary'}
          </button>
        ))}
        {view === 'day' && (
          <select value={date} onChange={e => setDate(e.target.value)} className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white">
            {days.map(d => <option key={d} value={d}>{d} ({DAY_NAMES[new Date(d + 'T00:00:00Z').getUTCDay()]}){d === today ? ' · today' : ''}</option>)}
          </select>
        )}
        <button onClick={exportCsv} className="ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700">
          <Download size={13} /> Download {month} (CSV)
        </button>
      </div>

      {view === 'day' ? (
        <div className="overflow-x-auto rounded-2xl border border-slate-800">
          <table className="w-full text-xs">
            <thead className="bg-slate-900 text-slate-400">
              <tr>{['Person', 'Status', 'Check in', 'Check out', 'Hours', 'Note', ''].map(h => <th key={h} className="text-left px-3 py-2 font-semibold">{h}</th>)}</tr>
            </thead>
            <tbody>
              {people.map(u => {
                const row = ts.attendance.find(a => a.userId === u.id && a.workDate === date);
                const lv = leaveOn(ts.leaves, u.id, date);
                const st = dayStatus(date, today, ts.rules, row, lv, u.joinedAt);
                const editing = edit?.userId === u.id;
                return (
                  <tr key={u.id} className="border-t border-slate-800 align-middle">
                    <td className="px-3 py-2 text-white whitespace-nowrap">{u.name}</td>
                    <td className="px-3 py-2"><Badge s={st.status} extra={st.late && st.status !== 'late' ? 'late' : lv ? LEAVE_LABEL[lv.type] : undefined} /></td>
                    {editing ? (
                      <>
                        <td className="px-3 py-2"><input type="time" value={edit!.inT} onChange={e => setEdit({ ...edit!, inT: e.target.value })} className={`${field} w-28 [color-scheme:dark]`} /></td>
                        <td className="px-3 py-2"><input type="time" value={edit!.outT} onChange={e => setEdit({ ...edit!, outT: e.target.value })} className={`${field} w-28 [color-scheme:dark]`} /></td>
                        <td className="px-3 py-2 text-slate-500">—</td>
                        <td className="px-3 py-2"><input value={edit!.note} onChange={e => setEdit({ ...edit!, note: e.target.value })} placeholder="Why corrected" className={field} /></td>
                        <td className="px-3 py-2 whitespace-nowrap space-x-2">
                          <button onClick={saveEdit} className="text-emerald-300 hover:text-white font-semibold">Save</button>
                          <button onClick={() => setEdit(null)} className="text-slate-400 hover:text-white">Cancel</button>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-3 py-2 text-white">{row ? timeInZone(row.checkIn, tz) : '—'}</td>
                        <td className="px-3 py-2 text-white">{row?.checkOut ? timeInZone(row.checkOut, tz) : '—'}</td>
                        <td className="px-3 py-2 font-mono text-slate-300">{row?.checkOut ? fmtHours(st.hours) : row ? `${fmtHours(hoursBetween(row.checkIn, new Date().toISOString()))}…` : '—'}</td>
                        <td className="px-3 py-2 text-slate-500 max-w-[220px] truncate">{row?.note}{row?.editedBy ? ' (corrected)' : ''}</td>
                        <td className="px-3 py-2 whitespace-nowrap space-x-2">
                          {isAdmin && date <= today && (
                            <button title="Correct this day" onClick={() => setEdit({
                              userId: u.id, id: row?.id, note: row?.note || '',
                              inT: row ? isoToZonedHHMM(row.checkIn, tz) : ts.rules.workStart,
                              outT: row?.checkOut ? isoToZonedHHMM(row.checkOut, tz) : '',
                            })} className="text-slate-400 hover:text-white"><Pencil size={13} /></button>
                          )}
                          {isAdmin && row && (
                            <button title="Remove this day" className="text-slate-500 hover:text-red-400" onClick={async () => {
                              if (await confirmDialog({ title: `Remove ${u.name}'s attendance on ${date}?`, message: 'The day will show as absent unless they are on leave.', confirmLabel: 'Remove', danger: true }))
                                await result(ts.deleteAttendance(row.id), 'Attendance removed');
                            }}><XCircle size={13} /></button>
                          )}
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-800">
          <table className="w-full text-xs">
            <thead className="bg-slate-900 text-slate-400">
              <tr>{['Person', 'Present', 'Late', 'Half days', 'Leave', 'Absent', 'No check-out', 'Total hours'].map(h => <th key={h} className="text-left px-3 py-2 font-semibold">{h}</th>)}</tr>
            </thead>
            <tbody>
              {people.map(u => {
                const s = summarize(u.id, u.joinedAt, days, today, ts);
                return (
                  <tr key={u.id} className="border-t border-slate-800">
                    <td className="px-3 py-2 text-white">{u.name}</td>
                    <td className="px-3 py-2 text-emerald-300">{s.present}</td>
                    <td className="px-3 py-2 text-amber-300">{s.late}</td>
                    <td className="px-3 py-2 text-yellow-200">{s.half}</td>
                    <td className="px-3 py-2 text-violet-300">{s.leave}</td>
                    <td className="px-3 py-2 text-rose-300">{s.absent}</td>
                    <td className="px-3 py-2 text-orange-300">{s.noCheckout}</td>
                    <td className="px-3 py-2 font-mono text-cyan-300">{fmtHours(s.hours)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Team leave (view only for leads; admins decide in "Leave approvals") */}
      <div className="space-y-2">
        <h3 className="text-sm font-bold text-white">Leave this month</h3>
        {(() => {
          const list = ts.leaves.filter(l => people.some(p => p.id === l.userId) && l.status !== 'cancelled' && l.endDate >= days[0] && l.startDate <= days[days.length - 1]);
          return list.length === 0 ? <p className="text-xs text-slate-400">No leave this month.</p> : list.map(l => (
            <div key={l.id} className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800 flex items-center justify-between text-xs">
              <span className="text-slate-200">{nameOf(l.userId)} · {LEAVE_LABEL[l.type]} · {l.startDate}{l.endDate !== l.startDate ? ` → ${l.endDate}` : ''} · {l.days}d</span>
              <LeaveBadge s={l.status} />
            </div>
          ));
        })()}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------------
const ApprovalsPanel: React.FC<{ ts: TS; nameOf: (id?: string) => string; result: (p: Promise<string | null>, ok: string) => Promise<boolean> }> =
  ({ ts, nameOf, result }) => {
    const [notes, setNotes] = useState<Record<string, string>>({});
    const pending = ts.leaves.filter(l => l.status === 'pending');
    const decided = ts.leaves.filter(l => l.status === 'approved' || l.status === 'rejected').slice(0, 20);
    const year = new Date().getFullYear().toString();
    const usedBy = (u: string, k: LeaveType) => ts.leaves.filter(l => l.userId === u && l.type === k && l.status === 'approved' && l.startDate.startsWith(year)).reduce((s, l) => s + l.days, 0);
    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <h3 className="text-sm font-bold text-white">Waiting for your decision ({pending.length})</h3>
          {pending.length === 0 ? <p className="text-xs text-slate-400">No pending requests.</p> : pending.map(l => {
            const left = l.type === 'unpaid' ? null : ts.rules.allowance[l.type] - usedBy(l.userId, l.type);
            return (
              <div key={l.id} className="p-4 rounded-2xl bg-slate-900 border border-slate-700 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="text-white font-semibold">{nameOf(l.userId)}</span>
                    <span className="text-slate-300"> · {LEAVE_LABEL[l.type]} · {l.startDate}{l.endDate !== l.startDate ? ` → ${l.endDate}` : ''} · {l.days} day{l.days === 1 ? '' : 's'}{l.halfDay ? ' (half)' : ''}</span>
                  </div>
                  {left !== null && <span className={`text-[11px] ${left - l.days < 0 ? 'text-rose-300' : 'text-slate-400'}`}>{left} {LEAVE_LABEL[l.type].toLowerCase()} days left</span>}
                </div>
                {l.reason && <div className="text-xs text-slate-400">Reason: {l.reason}</div>}
                <div className="flex flex-wrap items-center gap-2">
                  <input value={notes[l.id] || ''} onChange={e => setNotes({ ...notes, [l.id]: e.target.value })} placeholder="Note to them (optional)" className={`${field} flex-1 min-w-[180px]`} />
                  <button onClick={() => result(ts.decideLeave(l.id, true, notes[l.id] || ''), `Approved ${nameOf(l.userId)}'s leave`)}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500"><CheckCircle2 size={13} /> Approve</button>
                  <button onClick={() => result(ts.decideLeave(l.id, false, notes[l.id] || ''), `Rejected ${nameOf(l.userId)}'s leave`)}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500"><XCircle size={13} /> Reject</button>
                </div>
              </div>
            );
          })}
        </div>
        <div className="space-y-2">
          <h3 className="text-sm font-bold text-white">Recently decided</h3>
          {decided.length === 0 ? <p className="text-xs text-slate-400">Nothing yet.</p> : decided.map(l => (
            <div key={l.id} className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800 flex items-center justify-between text-xs gap-2">
              <span className="text-slate-200 truncate">{nameOf(l.userId)} · {LEAVE_LABEL[l.type]} · {l.startDate}{l.endDate !== l.startDate ? ` → ${l.endDate}` : ''} · {l.days}d{l.decidedBy ? ` · by ${nameOf(l.decidedBy)}` : ''}</span>
              <LeaveBadge s={l.status} />
            </div>
          ))}
        </div>
      </div>
    );
  };

// ---------------------------------------------------------------------------------
const RulesPanel: React.FC<{ rules: TimesheetRules; onSave: (r: TimesheetRules) => void }> = ({ rules, onSave }) => {
  const [r, setR] = useState(rules);
  useEffect(() => setR(rules), [rules]);
  const num = (v: string) => Math.max(0, Number(v) || 0);
  return (
    <form onSubmit={e => { e.preventDefault(); onSave(r); }} className="p-5 rounded-2xl bg-slate-900 border border-slate-700 space-y-4 max-w-3xl">
      <h3 className="text-sm font-bold text-white">Company timesheet rules</h3>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div><label className="block text-xs text-slate-400 mb-1">Office start time</label><input type="time" value={r.workStart} onChange={e => setR({ ...r, workStart: e.target.value })} className={`${field} [color-scheme:dark]`} /></div>
        <div><label className="block text-xs text-slate-400 mb-1">Late after (minutes)</label><input type="number" min={0} value={r.graceMinutes} onChange={e => setR({ ...r, graceMinutes: num(e.target.value) })} className={field} /></div>
        <div><label className="block text-xs text-slate-400 mb-1">Full day (hours)</label><input type="number" min={1} step={0.5} value={r.fullDayHours} onChange={e => setR({ ...r, fullDayHours: num(e.target.value) || 8 })} className={field} /></div>
        <div><label className="block text-xs text-slate-400 mb-1">Time zone</label><input value={r.timezone} onChange={e => setR({ ...r, timezone: e.target.value })} className={field} /></div>
      </div>
      <div>
        <label className="block text-xs text-slate-400 mb-1.5">Weekly offs</label>
        <div className="flex flex-wrap gap-1.5">
          {DAY_NAMES.map((d, i) => {
            const on = r.weeklyOffs.includes(i);
            return (
              <button key={d} type="button" onClick={() => setR({ ...r, weeklyOffs: on ? r.weeklyOffs.filter(x => x !== i) : [...r.weeklyOffs, i].sort() })}
                className={`px-3 py-1 rounded-full text-[11px] border ${on ? 'bg-indigo-600/30 border-indigo-500/60 text-indigo-100' : 'bg-slate-950 border-slate-700 text-slate-400'}`}>{on ? '✓ ' : ''}{d}</button>
            );
          })}
        </div>
      </div>
      <div>
        <label className="block text-xs text-slate-400 mb-1.5">Leave per person per year (days)</label>
        <div className="grid grid-cols-3 gap-3 max-w-md">
          {(['casual', 'sick', 'earned'] as const).map(k => (
            <div key={k}><label className="block text-[11px] text-slate-500 mb-1">{LEAVE_LABEL[k]}</label>
              <input type="number" min={0} step={0.5} value={r.allowance[k]} onChange={e => setR({ ...r, allowance: { ...r.allowance, [k]: num(e.target.value) } })} className={field} /></div>
          ))}
        </div>
        <p className="text-[10px] text-slate-500 mt-1">Unpaid leave has no limit.</p>
      </div>
      <div className="flex justify-end"><button className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500">Save rules</button></div>
    </form>
  );
};

export default TimesheetView;

