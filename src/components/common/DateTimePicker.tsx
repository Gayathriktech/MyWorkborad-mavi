import React, { useEffect, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Clock } from 'lucide-react';

// Calendar pop-up with OK / Cancel, used instead of the browser's own picker.
// value: 'YYYY-MM-DDTHH:mm' (mode "datetime") or 'YYYY-MM-DD' (mode "date"), or ''.

interface Props {
  value: string;
  onChange: (value: string) => void;
  mode?: 'datetime' | 'date';
  placeholder?: string;
  className?: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

const parse = (v: string) => {
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
  if (!m) return null;
  return { y: +m[1], mo: +m[2] - 1, d: +m[3], h: m[4] ? +m[4] : 10, mi: m[5] ? +m[5] : 0 };
};

const label = (v: string, mode: 'datetime' | 'date') => {
  const p = parse(v);
  if (!p) return '';
  const date = `${pad(p.d)} ${MONTHS[p.mo].slice(0, 3)} ${p.y}`;
  if (mode === 'date') return date;
  const h12 = p.h % 12 || 12;
  return `${date}, ${h12}:${pad(p.mi)} ${p.h < 12 ? 'AM' : 'PM'}`;
};

export const DateTimePicker: React.FC<Props> = ({ value, onChange, mode = 'datetime', placeholder = 'Pick a date', className = '' }) => {
  const [open, setOpen] = useState(false);
  const now = new Date();
  const init = parse(value) || { y: now.getFullYear(), mo: now.getMonth(), d: now.getDate(), h: 10, mi: 0 };
  const [draft, setDraft] = useState(init);
  const [view, setView] = useState({ y: init.y, mo: init.mo });
  const boxRef = useRef<HTMLDivElement>(null);

  const openPicker = () => {
    const p = parse(value) || { y: now.getFullYear(), mo: now.getMonth(), d: now.getDate(), h: 10, mi: 0 };
    setDraft(p);
    setView({ y: p.y, mo: p.mo });
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const onClick = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClick);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('mousedown', onClick); };
  }, [open]);

  const confirm = () => {
    const date = `${draft.y}-${pad(draft.mo + 1)}-${pad(draft.d)}`;
    onChange(mode === 'date' ? date : `${date}T${pad(draft.h)}:${pad(draft.mi)}`);
    setOpen(false);
  };

  const firstDay = new Date(view.y, view.mo, 1).getDay();
  const daysInMonth = new Date(view.y, view.mo + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(firstDay).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  const shiftMonth = (delta: number) => {
    const d = new Date(view.y, view.mo + delta, 1);
    setView({ y: d.getFullYear(), mo: d.getMonth() });
  };
  const isToday = (d: number) => d === now.getDate() && view.mo === now.getMonth() && view.y === now.getFullYear();
  const isSel = (d: number) => d === draft.d && view.mo === draft.mo && view.y === draft.y;

  const h12 = draft.h % 12 || 12;
  const pm = draft.h >= 12;
  const setHour12 = (h: number) => setDraft(p => ({ ...p, h: (h % 12) + (pm ? 12 : 0) }));
  const setPm = (v: boolean) => setDraft(p => ({ ...p, h: (p.h % 12) + (v ? 12 : 0) }));
  const sel = 'px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:ring-1 focus:ring-indigo-500';

  return (
    <div className="relative" ref={boxRef}>
      <button
        type="button"
        onClick={() => (open ? setOpen(false) : openPicker())}
        className={`w-full flex items-center justify-between gap-2 text-left ${className}`}
      >
        <span className={value ? '' : 'text-slate-500'}>{value ? label(value, mode) : placeholder}</span>
        <Calendar size={14} className="text-slate-400 shrink-0" />
      </button>

      {open && (
        <div className="absolute z-50 mt-1.5 w-72 rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl p-3 space-y-3">
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => shiftMonth(-1)} className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300" aria-label="Previous month"><ChevronLeft size={16} /></button>
            <span className="text-sm font-semibold text-white">{MONTHS[view.mo]} {view.y}</span>
            <button type="button" onClick={() => shiftMonth(1)} className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300" aria-label="Next month"><ChevronRight size={16} /></button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {DAYS.map(d => <div key={d} className="text-[10px] font-semibold text-slate-500 py-1">{d}</div>)}
            {cells.map((d, i) => d === null ? <div key={`e${i}`} /> : (
              <button
                type="button"
                key={i}
                onClick={() => setDraft(p => ({ ...p, y: view.y, mo: view.mo, d }))}
                className={`h-8 rounded-lg text-xs transition-colors ${
                  isSel(d) ? 'bg-indigo-600 text-white font-bold'
                  : isToday(d) ? 'border border-indigo-500/60 text-white hover:bg-slate-800'
                  : 'text-slate-300 hover:bg-slate-800'}`}
              >
                {d}
              </button>
            ))}
          </div>

          {mode === 'datetime' && (
            <div className="flex items-center gap-2 pt-2 border-t border-slate-800">
              <Clock size={14} className="text-slate-400" />
              <select value={h12} onChange={e => setHour12(+e.target.value)} className={sel} aria-label="Hour">
                {Array.from({ length: 12 }, (_, i) => i + 1).map(h => <option key={h} value={h}>{h}</option>)}
              </select>
              <span className="text-slate-400">:</span>
              <select value={draft.mi} onChange={e => setDraft(p => ({ ...p, mi: +e.target.value }))} className={sel} aria-label="Minute">
                {[0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55].map(m => <option key={m} value={m}>{pad(m)}</option>)}
                {draft.mi % 5 !== 0 && <option value={draft.mi}>{pad(draft.mi)}</option>}
              </select>
              <div className="flex rounded-lg border border-slate-700 overflow-hidden ml-auto">
                {['AM', 'PM'].map(x => (
                  <button
                    type="button"
                    key={x}
                    onClick={() => setPm(x === 'PM')}
                    className={`px-2 py-1 text-[11px] font-semibold ${(x === 'PM') === pm ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:bg-slate-800'}`}
                  >
                    {x}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={() => { setDraft(p => ({ ...p, y: now.getFullYear(), mo: now.getMonth(), d: now.getDate() })); setView({ y: now.getFullYear(), mo: now.getMonth() }); }}
              className="text-[11px] text-indigo-300 hover:text-white"
            >
              Today
            </button>
            <div className="flex gap-2">
              <button type="button" onClick={() => setOpen(false)} className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 border border-slate-700">
                Cancel
              </button>
              <button type="button" onClick={confirm} className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500">
                OK
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
