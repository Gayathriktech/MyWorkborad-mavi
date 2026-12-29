import { Task, TaskStatus } from '../types';

// How far along a task counts, by its column.
export const STATUS_PROGRESS: Record<TaskStatus, number> = {
  backlog: 0,
  todo: 10,
  in_progress: 40,
  blocked: 40, // work had started, then got stuck
  review: 70,
  done: 100,
};

// Sprint progress: each task's column percentage, weighted by its story points
// (so a big task counts more than a small one). Tasks with 0 points count as 1.
export const sprintProgress = (tasks: Task[]) => {
  if (!tasks.length) return 0;
  const weight = (t: Task) => Math.max(1, t.storyPoints || 0);
  const total = tasks.reduce((s, t) => s + weight(t), 0);
  const got = tasks.reduce((s, t) => s + weight(t) * (STATUS_PROGRESS[t.status] ?? 0), 0);
  return Math.round(got / total);
};
