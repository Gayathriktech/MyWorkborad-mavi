import React, { useState } from 'react';
import { useConfirm } from '../common/ConfirmDialog';
import { DateTimePicker } from '../common/DateTimePicker';
import { useWorkspace } from '../../context/WorkspaceContext';
import { Task, Sprint } from '../../types';
import { TaskCard } from './TaskCard';
import { ageInDays, dueState, DUE_STYLE } from '../../lib/deadline';
import { sprintProgress } from '../../lib/progress';
import { TaskModal } from './TaskModal';
import { 
  Flame, 
  Play, 
  CheckCircle, 
  Plus, 
  Calendar, 
  Layers, 
  ArrowRight,
  Clock,
  Trash2,
  Pencil
} from 'lucide-react';

export const BacklogView: React.FC = () => {
  const { 
    projectTasks, 
    sprints, 
    activeSprint, 
    activeProject, 
    activeTenant, 
    createSprint, 
    updateSprintStatus,
    deleteSprint,
    updateSprintDates,
    updateTask,
    isViewer,
  } = useWorkspace();

  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [isCreatingSprint, setIsCreatingSprint] = useState(false);
  // Editing a sprint's dates
  const [editDates, setEditDates] = useState<{ id: string; start: string; end: string } | null>(null);
  const [newSprintName, setNewSprintName] = useState('');
  const [newSprintGoal, setNewSprintGoal] = useState('');
  const [newSprintStart, setNewSprintStart] = useState(new Date().toISOString().split('T')[0]);
  const [newSprintEnd, setNewSprintEnd] = useState(
    new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0]
  );

  const order = { active: 0, planning: 1, completed: 2 } as const;
  const projectSprints = sprints
    .filter(sp => sp.projectId === activeProject.id)
    .sort((x, y) => order[x.status] - order[y.status] || x.startDate.localeCompare(y.startDate));
  const openSprints = projectSprints.filter(sp => sp.status !== 'completed');
  const backlogTasks = projectTasks.filter(t => !t.sprintId || !projectSprints.some(sp => sp.id === t.sprintId));
  const alertDays = activeTenant.backlogAlertDays ?? 7;
  const waitingTooLong = (t: Task) => t.status !== 'done' && ageInDays(t) >= alertDays;
  const staleCount = backlogTasks.filter(waitingTooLong).length;

  const handleCreateSprint = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSprintName.trim()) return;
    createSprint(newSprintName, newSprintGoal, newSprintStart, newSprintEnd);
    setNewSprintName('');
    setNewSprintGoal('');
    setIsCreatingSprint(false);
  };

  const confirmDialog = useConfirm();
  const unfinished = (sp: Sprint) => projectTasks.filter(t => t.sprintId === sp.id && t.status !== 'done').length;

  const startSprint = async (sp: Sprint) => {
    const current = projectSprints.find(x => x.status === 'active');
    if (current) {
      const n = unfinished(current);
      const ok = await confirmDialog({
        title: `Start ${sp.name}?`,
        message: `Only one sprint can be active at a time, so "${current.name}" will be marked completed`
          + (n ? ` and its ${n} unfinished task${n > 1 ? 's' : ''} will go back to the backlog.` : '.'),
        confirmLabel: 'Start sprint',
      });
      if (!ok) return;
    }
    updateSprintStatus(sp.id, 'active');
  };

  const completeSprint = async (sp: Sprint) => {
    const n = unfinished(sp);
    const ok = await confirmDialog({
      title: `Complete ${sp.name}?`,
      message: n ? `${n} unfinished task${n > 1 ? 's' : ''} will go back to the backlog.` : 'All its tasks are done.',
      confirmLabel: 'Complete sprint',
    });
    if (ok) updateSprintStatus(sp.id, 'completed');
  };

  const removeSprint = async (sp: Sprint) => {
    const n = projectTasks.filter(t => t.sprintId === sp.id).length;
    const ok = await confirmDialog({
      title: `Delete ${sp.name}?`,
      message: (n ? `Its ${n} task${n > 1 ? 's' : ''} will not be deleted; ${n > 1 ? 'they go' : 'it goes'} back to the backlog. ` : '')
        + 'The sprint itself cannot be brought back.',
      confirmLabel: 'Delete sprint',
      danger: true,
    });
    if (ok) await deleteSprint(sp.id);
  };

  const saveSprintDates = async () => {
    if (!editDates) return;
    if (editDates.end < editDates.start) { confirmDialog({ title: 'Check the dates', message: 'The end date must be on or after the start date.', confirmLabel: 'OK' }); return; }
    const sp = projectSprints.find(x => x.id === editDates.id);
    const late = projectTasks.filter(t => t.sprintId === editDates.id && t.status !== 'done' && (!t.dueDate || t.dueDate > editDates.end)).length;
    if (late) {
      const ok = await confirmDialog({
        title: `Change ${sp?.name || 'sprint'} dates?`,
        message: `${late} unfinished task${late > 1 ? 's are' : ' is'} due after ${editDates.end} (or ha${late > 1 ? 've' : 's'} no due date). ${late > 1 ? 'Their' : 'Its'} due date will move to ${editDates.end}.`,
        confirmLabel: 'Save dates',
      });
      if (!ok) return;
    }
    if (await updateSprintDates(editDates.id, editDates.start, editDates.end)) setEditDates(null);
  };

  const moveTaskToSprint = (taskId: string, targetSprintId?: string) => {
    updateTask(taskId, { sprintId: targetSprintId || '' }); // '' clears it in the database
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-8 bg-slate-950">
      
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
            <Layers size={20} className="text-indigo-400" />
            Sprint & Backlog Planning
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Plan milestones, allocate story points, and commit tickets to sprint cycles.
          </p>
        </div>

        {!isViewer && (
        <button
          onClick={() => setIsCreatingSprint(true)}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 transition-colors"
        >
          <Plus size={14} />
          <span>Create Sprint</span>
        </button>
        )}
      </div>

      {/* New Sprint Modal */}
      {isCreatingSprint && (
        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-700 space-y-4 max-w-xl animate-in fade-in">
          <h3 className="text-sm font-bold text-white">Create New Sprint Cycle</h3>
          <form onSubmit={handleCreateSprint} className="space-y-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Sprint Name</label>
              <input
                type="text"
                value={newSprintName}
                onChange={(e) => setNewSprintName(e.target.value)}
                placeholder="e.g. Sprint 25: GraphQL API Federation"
                className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                required
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Sprint Goal</label>
              <textarea
                rows={2}
                value={newSprintGoal}
                onChange={(e) => setNewSprintGoal(e.target.value)}
                placeholder="What is the objective of this sprint?"
                className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Start Date</label>
                <DateTimePicker
                  mode="date"
                  value={newSprintStart}
                  onChange={setNewSprintStart}
                  className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">End Date</label>
                <DateTimePicker
                  mode="date"
                  value={newSprintEnd}
                  onChange={setNewSprintEnd}
                  className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsCreatingSprint(false)}
                className="px-3 py-1.5 rounded-lg text-xs text-slate-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500"
              >
                Save Sprint
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Change sprint dates */}
      {editDates && (
        <div className="p-4 rounded-2xl bg-slate-900 border border-indigo-700/60 space-y-3 max-w-xl animate-in fade-in">
          <h3 className="text-sm font-bold text-white">
            Change dates: {projectSprints.find(x => x.id === editDates.id)?.name}
          </h3>
          <p className="text-[11px] text-slate-400">Unfinished tasks in this sprint that are due after the new end date will be moved to the new end date.</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Start Date</label>
              <DateTimePicker mode="date" value={editDates.start} onChange={v => setEditDates(d => d && { ...d, start: v })}
                className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white" />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">End (Due) Date</label>
              <DateTimePicker mode="date" value={editDates.end} onChange={v => setEditDates(d => d && { ...d, end: v })}
                className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditDates(null)} className="px-3 py-1.5 rounded-lg text-xs text-slate-400 hover:text-white">Cancel</button>
            <button type="button" onClick={saveSprintDates} className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500">Save dates</button>
          </div>
        </div>
      )}

      {/* Sprints (active first, then planned, then completed) */}
      <div className="space-y-4">
        {projectSprints.length === 0 && (
          <div className="p-6 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-2xl">
            No sprints yet for {activeProject.name}. Click <b>Create Sprint</b> to plan the first one (sprints are optional).
          </div>
        )}
        {projectSprints.map(sprint => {
          const tasksIn = projectTasks.filter(t => t.sprintId === sprint.id);
          const points = tasksIn.reduce((s, t) => s + t.storyPoints, 0);
          const done = tasksIn.filter(t => t.status === 'done').length;
          const badge =
            sprint.status === 'active' ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
            : sprint.status === 'planning' ? 'bg-blue-500/20 text-blue-300 border-blue-500/30'
            : 'bg-slate-700/40 text-slate-400 border-slate-600';
          return (
            <div key={sprint.id} className={`p-4 rounded-2xl border space-y-3 ${sprint.status === 'completed' ? 'bg-slate-900/40 border-slate-800/60 opacity-80' : 'bg-slate-900/80 border-slate-800'}`}>
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center">
                    {sprint.status === 'completed' ? <CheckCircle size={18} /> : <Flame size={18} />}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-white flex items-center gap-2">
                      <span>{sprint.name}</span>
                      <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full border capitalize ${badge}`}>
                        {sprint.status === 'planning' ? 'Planned' : sprint.status}
                      </span>
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">{sprint.goal || 'No goal written'}</div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-mono text-slate-400 flex items-center gap-1">
                    <Calendar size={12} /> {sprint.startDate} → {sprint.endDate}
                  </span>
                  {!isViewer && sprint.status !== 'completed' && (
                    <button
                      onClick={() => setEditDates({ id: sprint.id, start: sprint.startDate, end: sprint.endDate })}
                      className="p-2 rounded-xl text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 border border-slate-700"
                      title="Change the sprint dates (tasks due later move to the new end date)"
                      aria-label={`Change dates of ${sprint.name}`}
                    >
                      <Pencil size={14} />
                    </button>
                  )}
                  {!isViewer && sprint.status === 'planning' && (
                    <button
                      onClick={() => startSprint(sprint)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 transition-colors"
                      title={activeSprint ? `Starting this completes ${activeSprint.name}` : 'Start this sprint'}
                    >
                      <Play size={14} /> <span>Start Sprint</span>
                    </button>
                  )}
                  {!isViewer && sprint.status === 'active' && (
                    <button
                      onClick={() => completeSprint(sprint)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-emerald-400 bg-emerald-950/40 border border-emerald-700/50 hover:bg-emerald-900/40 transition-colors"
                    >
                      <CheckCircle size={14} /> <span>Complete Sprint</span>
                    </button>
                  )}
                  {!isViewer && sprint.status === 'completed' && (
                    <button
                      onClick={() => updateSprintStatus(sprint.id, 'planning')}
                      className="px-3 py-1.5 rounded-xl text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 border border-slate-700"
                      title="Move this sprint back to Planned"
                    >
                      Reopen
                    </button>
                  )}
                  {!isViewer && (
                    <button
                      onClick={() => removeSprint(sprint)}
                      className="p-2 rounded-xl text-slate-400 hover:text-red-400 bg-slate-800 hover:bg-red-950/40 border border-slate-700 hover:border-red-800/60 transition-colors"
                      title="Delete this sprint (its tasks go back to the backlog)"
                      aria-label={`Delete ${sprint.name}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>

              <div className="pt-1">
                <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 flex items-center justify-between">
                  <span>Tasks ({tasksIn.length}) · {done} done · {sprintProgress(tasksIn)}% progress</span>
                  <span className="font-mono">{points} story points</span>
                </div>
                <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden mb-3" title="Backlog 0% · To Do 10% · In Progress 40% · Review 70% · Done 100%">
                  <div className="h-full rounded-full bg-cyan-500 transition-all duration-500" style={{ width: `${sprintProgress(tasksIn)}%` }} />
                </div>
                <div className="space-y-2">
                  {tasksIn.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-xl">
                      No tasks yet. Use <b>Move to sprint</b> in the Backlog below, or pick this sprint when creating a task.
                    </div>
                  ) : (
                    tasksIn.map(task => (
                      <div
                        key={task.id}
                        onClick={() => setSelectedTask(task)}
                        className="p-3 rounded-xl bg-slate-950/80 hover:bg-slate-800 border border-slate-800 flex items-center justify-between gap-4 cursor-pointer transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="text-xs font-mono font-bold text-indigo-400">{task.key}</span>
                          <span className="text-xs font-medium text-slate-200 truncate">{task.title}</span>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 capitalize">{task.status.replace('_', ' ')}</span>
                          <span className="w-5 h-5 rounded-full bg-slate-800 text-[10px] flex items-center justify-center font-mono text-slate-300">{task.storyPoints}</span>
                          {!isViewer && sprint.status !== 'completed' && (
                            <button
                              onClick={(e) => { e.stopPropagation(); moveTaskToSprint(task.id, undefined); }}
                              className="text-[11px] text-slate-400 hover:text-rose-400 px-2 py-1 rounded hover:bg-slate-800"
                              title="Send back to Backlog"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Backlog Section */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="text-sm font-bold text-white flex items-center gap-2">
            <span>Backlog Pool ({backlogTasks.length})</span>
            <span className="text-xs font-mono text-slate-400">
              {backlogTasks.reduce((s, t) => s + t.storyPoints, 0)} pts unassigned
            </span>
          </div>
        </div>
        {staleCount > 0 && (
          <div className="p-2.5 rounded-xl bg-orange-950/30 border border-orange-700/50 text-[11px] text-orange-200">
            {staleCount} task{staleCount > 1 ? 's have' : ' has'} been waiting in the Backlog for {alertDays}+ days. Move {staleCount > 1 ? 'them' : 'it'} into a sprint or give {staleCount > 1 ? 'them' : 'it'} to someone.
          </div>
        )}

        <div className="space-y-2">
          {backlogTasks.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-xl">
              Backlog is clear! All tickets are assigned to sprints.
            </div>
          ) : (
            backlogTasks.map(task => (
              <div
                key={task.id}
                onClick={() => setSelectedTask(task)}
                className={`p-3 rounded-xl bg-slate-900/60 hover:bg-slate-800 border flex items-center justify-between gap-4 cursor-pointer transition-colors ${
                  task.priority === 'urgent' && task.status !== 'done' ? 'border-rose-500/80 bg-rose-950/50' : dueState(task) ? DUE_STYLE[dueState(task)!].card : waitingTooLong(task) ? 'border-orange-600/60' : 'border-slate-800'}`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-xs font-mono font-bold text-slate-400">
                    {task.key}
                  </span>
                  <span className="text-xs font-medium text-slate-200 truncate">
                    {task.title}
                  </span>
                  {dueState(task) && (
                    <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border shrink-0 ${DUE_STYLE[dueState(task)!].badge}`}>{DUE_STYLE[dueState(task)!].label(task)}</span>
                  )}
                  {waitingTooLong(task) && (
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded border shrink-0 bg-orange-500/15 text-orange-200 border-orange-500/40">Waiting {ageInDays(task)}d</span>
                  )}
                  {task.tags.map(tag => (
                    <span key={tag} className="text-[10px] text-slate-500 bg-slate-950 px-1.5 py-0.5 rounded border border-slate-800 hidden md:inline">
                      #{tag}
                    </span>
                  ))}
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="w-5 h-5 rounded-full bg-slate-800 text-[10px] flex items-center justify-center font-mono text-slate-300">
                    {task.storyPoints}
                  </span>
                  {!isViewer && openSprints.length > 0 && (
                    <select
                      value=""
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => { if (e.target.value) moveTaskToSprint(task.id, e.target.value); }}
                      className="text-[11px] font-semibold text-cyan-300 bg-cyan-950/40 border border-cyan-800/40 rounded-lg px-2 py-1"
                    >
                      <option value="">Move to sprint…</option>
                      {openSprints.map(sp => <option key={sp.id} value={sp.id}>{sp.name}</option>)}
                    </select>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {selectedTask && (
        <TaskModal
          task={selectedTask}
          onClose={() => setSelectedTask(null)}
        />
      )}
    </div>
  );
};
