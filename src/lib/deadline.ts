import { Task } from '../types';

// Local calendar date as 'YYYY-MM-DD'.
export const todayStr = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to + 'T00:00:00') - Date.parse(from + 'T00:00:00')) / 86400000);

export type DueState = 'overdue' | 'today' | 'soon' | null;

// Overdue = past its due date; today = due today; soon = due in the next 2 days.
export const dueState = (task: Task): DueState => {
  if (!task.dueDate || task.status === 'done') return null;
  const left = daysBetween(todayStr(), task.dueDate.slice(0, 10));
  if (left < 0) return 'overdue';
  if (left === 0) return 'today';
  if (left <= 2) return 'soon';
  return null;
};

export const daysOverdue = (task: Task) => (task.dueDate ? -daysBetween(todayStr(), task.dueDate.slice(0, 10)) : 0);

// How many days old a task in the Backlog is (counted from when it was created).
export const daysInBacklog = (task: Task) => {
  if (task.status !== 'backlog') return 0;
  const since = (task.createdAt || task.updatedAt || '').slice(0, 10);
  return since ? Math.max(0, daysBetween(since, todayStr())) : 0;
};

export const DUE_STYLE: Record<Exclude<DueState, null>, { card: string; badge: string; label: (t: Task) => string }> = {
  overdue: {
    card: 'border-rose-500/70 bg-rose-950/30 hover:border-rose-400',
    badge: 'bg-rose-500/20 text-rose-200 border-rose-500/50',
    label: t => `Overdue ${daysOverdue(t)}d`,
  },
  today: {
    card: 'border-amber-500/70 bg-amber-950/20 hover:border-amber-400',
    badge: 'bg-amber-500/20 text-amber-200 border-amber-500/50',
    label: () => 'Due today',
  },
  soon: {
    card: 'border-yellow-500/50 hover:border-yellow-400',
    badge: 'bg-yellow-500/15 text-yellow-200 border-yellow-500/40',
    label: () => 'Due soon',
  },
};

// Days since a task was created (used for tasks still waiting in the Backlog pool).
export const ageInDays = (task: Task) => {
  const since = (task.createdAt || '').slice(0, 10);
  return since ? Math.max(0, daysBetween(since, todayStr())) : 0;
};
