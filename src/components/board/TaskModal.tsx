import React, { useState } from 'react';
import { DateTimePicker } from '../common/DateTimePicker';
import { useConfirm } from '../common/ConfirmDialog';
import { Task, TaskStatus, TaskPriority } from '../../types';
import { useWorkspace } from '../../context/WorkspaceContext';
import { 
  X, 
  Trash2, 
  Calendar, 
  CheckSquare, 
  Plus, 
  MessageSquare, 
  User as UserIcon, 
  Sparkles,
  Layers,
  Flag,
  Send,
  Building
} from 'lucide-react';

interface TaskModalProps {
  task: Task | null; // null if creating a new task
  initialStatus?: TaskStatus;
  onClose: () => void;
}

export const TaskModal: React.FC<TaskModalProps> = ({ task, initialStatus = 'todo', onClose }) => {
  const {
    activeTenant,
    tenantUsers,
    tasks,
    teams,
    tenantProjects,
    openPointsFor,
    sprints,
    activeProject,
    currentUser,
    createTask,
    updateTask,
    deleteTask,
    canDeleteTask,
    isViewer,
    addSubtask,
    toggleSubtask,
    addComment,
    activeSprint,
  } = useWorkspace();

  // Form states
  const [title, setTitle] = useState(task?.title || '');
  const [description, setDescription] = useState(task?.description || '');
  // A new task can't start as Done.
  const [status, setStatus] = useState<TaskStatus>(task?.status || (initialStatus === 'done' || initialStatus === 'blocked' ? 'todo' : initialStatus));
  const [priority, setPriority] = useState<TaskPriority>(task?.priority || 'medium');
  // Team / Department: defaults to the task's team, else its project's team.
  const startProject = tenantProjects.find(p => p.id === (task?.projectId || activeProject.id));
  const [teamId, setTeamId] = useState<string>(task?.teamId ?? startProject?.teamId ?? '');
  const startTeam = teams.find(t => t.id === (task?.teamId ?? startProject?.teamId));
  const defaultAssignee = task?.assigneeId
    || (startTeam ? (startTeam.memberIds.includes(currentUser?.id || '') ? currentUser!.id : '') : currentUser?.id || '');
  const [assigneeId, setAssigneeId] = useState(defaultAssignee);
  const [storyPoints, setStoryPoints] = useState(task?.storyPoints || 3);
  const [sprintId, setSprintId] = useState(task?.sprintId || activeSprint?.id || '');
  const [dueDate, setDueDate] = useState(
    task?.dueDate || new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0]
  );
  const [tagsStr, setTagsStr] = useState(task?.tags.join(', ') || '');
  const [clientRef, setClientRef] = useState(task?.clientRef || '');

  // The task as it is now (the `task` prop is a snapshot from when the window opened),
  // so ticking a subtask or posting a comment shows up straight away.
  const liveTask = task ? (tasks.find(t => t.id === task.id) || task) : undefined;

  // Subtask & Comment inputs
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [newCommentText, setNewCommentText] = useState('');

  const isEditing = !!task;
  // A User may tick subtasks and comment on their own task.
  const canWorkOnTask = !isViewer || (!!task && task.assigneeId === currentUser?.id);

  // Workload: open story points of the chosen person, including this task.
  const limit = activeTenant.maxPointsPerPerson ?? 5;
  const project = tenantProjects.find(p => p.id === (task?.projectId || activeProject.id));
  const projectTeam = teams.find(t => t.id === teamId); // the chosen Team / Department
  void project;
  const pointsAfter = (userId: string) => {
    const counted = task && task.assigneeId === userId && task.status !== 'done' ? task.storyPoints || 0 : 0;
    return openPointsFor(userId) - counted + (status === 'done' ? 0 : Number(storyPoints) || 0);
  };
  const assigneePoints = assigneeId ? pointsAfter(assigneeId) : 0;
  const overloaded = !isViewer && !!assigneeId && assigneePoints > limit;
  // The assignment would push this person over the limit. Keeping the person already
  // on the task with the same points is allowed (nothing new is added to them).
  const sameAsBefore = !!task && task.assigneeId === assigneeId && (task.storyPoints || 0) >= (Number(storyPoints) || 0);
  const blocked = overloaded && !sameAsBefore;
  // People sorted from least to most open work; anyone this task would overload can't be picked.
  const byLoad = (list: typeof tenantUsers) => [...list].sort((a, b) => openPointsFor(a.id) - openPointsFor(b.id) || a.name.localeCompare(b.name));
  // With a team chosen, only its members can be picked (plus whoever already has the task).
  const teamPeople = byLoad(projectTeam ? tenantUsers.filter(u => projectTeam.memberIds.includes(u.id) || u.id === task?.assigneeId) : tenantUsers);
  const isFull = (u: typeof tenantUsers[number]) => u.id !== task?.assigneeId && pointsAfter(u.id) > limit;
  const personOption = (u: typeof tenantUsers[number]) => (
    <option key={u.id} value={u.id} disabled={isFull(u)}>
      {u.name} · {openPointsFor(u.id)} pts{isFull(u) ? ' (full)' : ''}
    </option>
  );

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (blocked) return; // the warning above explains why

    const parsedTags = tagsStr
      .split(',')
      .map(t => t.trim())
      .filter(Boolean);

    if (isEditing && task) {
      updateTask(task.id, {
        title,
        description,
        status,
        priority,
        assigneeId,
        storyPoints: Number(storyPoints),
        sprintId, // '' = backlog (cleared in the database)
        dueDate,
        tags: parsedTags,
        teamId: teamId || '',
      });
      onClose();
    } else {
      createTask({
        title,
        description,
        status,
        priority,
        assigneeId,
        reporterId: currentUser?.id || tenantUsers[0]?.id || '',
        storyPoints: Number(storyPoints),
        sprintId: sprintId || undefined,
        dueDate,
        tags: parsedTags,
        subtasks: [],
        comments: [],
        teamId: teamId || undefined,
      });
      onClose();
    }
  };

  const handleAddSubtask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubtaskTitle.trim() || !task) return;
    addSubtask(task.id, newSubtaskTitle.trim());
    setNewSubtaskTitle('');
  };

  const handleAddComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCommentText.trim() || !task) return;
    addComment(task.id, newCommentText.trim());
    setNewCommentText('');
  };

  const confirmDialog = useConfirm();
  const handleDelete = async () => {
    if (!task) return;
    if (await confirmDialog({ title: `Delete ${task.key}?`, message: `"${task.title}" will be removed for everyone. This can't be undone.`, confirmLabel: 'Delete', danger: true })) {
      deleteTask(task.id);
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div 
        className="w-full max-w-3xl bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-in fade-in zoom-in-95"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Top Bar */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/40">
          <div className="flex items-center gap-2">
            <span 
              className="text-xs font-mono font-bold px-2 py-0.5 rounded border"
              style={{
                borderColor: `${activeTenant.primaryColor}55`,
                color: activeTenant.primaryColor,
                backgroundColor: `${activeTenant.primaryColor}15`,
              }}
            >
              {task?.key || `${activeTenant.ticketPrefix}-NEW`}
            </span>
            <span className="text-xs text-slate-400">
              {isEditing ? 'Ticket Details' : 'Create Task'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {isEditing && task && canDeleteTask(task.id) && (
              <button
                type="button"
                onClick={handleDelete}
                className="p-1.5 text-slate-400 hover:text-red-400 hover:bg-red-950/30 rounded-lg transition-colors"
                title="Delete Ticket"
              >
                <Trash2 size={16} />
              </button>
            )}
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-6 space-y-6">
          {isViewer && (
            <div className="p-2.5 rounded-xl bg-slate-800/60 border border-slate-700 text-[11px] text-slate-300">
              Move your task between columns on the board, tick its subtasks and add comments below. Your admin or team lead manages the details.
            </div>
          )}
          <fieldset disabled={isViewer} className="contents space-y-6">
          
          {/* Title Input */}
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1">
              Task Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Audit Postgres Row-Level Security policies"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-semibold text-base focus:outline-none focus:ring-2 focus:ring-indigo-500"
              required
            />
          </div>

          {/* Grid Settings: Status, Priority, Assignee, Story Points */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 bg-slate-950/60 p-4 rounded-xl border border-slate-800">
            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                Status
              </label>
              <select
                value={status}
                onChange={(e: any) => setStatus(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                <option value="backlog">Backlog</option>
                <option value="todo">To Do</option>
                <option value="in_progress">In Progress</option>
                <option value="review">Review / QA</option>
                {/* A new task can't start as Done or Blocked */}
                {(isEditing || status === 'done') && <option value="done">Done</option>}
                {(isEditing || status === 'blocked') && <option value="blocked">Blocked</option>}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e: any) => setPriority(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                Assignee
              </label>
              <select
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                <option value="">Unassigned</option>
                {projectTeam ? (
                  <optgroup label={`${projectTeam.name} members`}>
                    {teamPeople.map(personOption)}
                  </optgroup>
                ) : (
                  teamPeople.map(personOption)
                )}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                Story Points (Est.)
              </label>
              <input
                type="number"
                min="1"
                max="21"
                value={storyPoints}
                onChange={(e) => setStoryPoints(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
          </div>

          {overloaded && (
            <div className="p-3 rounded-xl bg-red-950/40 border border-red-800/60 text-xs text-red-200">
              <span className="font-semibold">{tenantUsers.find(u => u.id === assigneeId)?.name || 'This person'} is overloaded:</span>{' '}
              {assigneePoints} open story points with this task (limit {limit}).{' '}
              {blocked ? 'Choose someone with less work, lower the story points, or leave it unassigned.' : 'Finish some of their work before giving them more.'}
            </div>
          )}

          {/* Team / Department, Sprint, Due Date */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">
                Team / Department
              </label>
              <select
                value={teamId}
                onChange={(e) => {
                  const next = e.target.value;
                  setTeamId(next);
                  const t = teams.find(x => x.id === next);
                  if (t && assigneeId && !t.memberIds.includes(assigneeId)) setAssigneeId('');
                }}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                <option value="">No team (everyone)</option>
                {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">
                Sprint
              </label>
              <select
                value={sprintId}
                onChange={(e) => setSprintId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                <option value="">No Sprint (Backlog)</option>
                {sprints
                  .filter(s => s.projectId === (task?.projectId || activeProject.id) && (s.status !== 'completed' || s.id === sprintId))
                  .map(s => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.status === 'planning' ? 'planned' : s.status})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">
                Due Date
              </label>
              <DateTimePicker
                mode="date"
                value={dueDate}
                onChange={setDueDate}
                placeholder="No due date"
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
              />
            </div>

          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1">
              Description / Specifications
            </label>
            <textarea
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Add comprehensive acceptance criteria, technical details, or notes..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {/* Tags */}
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1">
              Labels / Tags (comma separated)
            </label>
            <input
              type="text"
              value={tagsStr}
              onChange={(e) => setTagsStr(e.target.value)}
              placeholder="e.g. Architecture, Security, Backend"
              className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          </fieldset>

          {/* Subtasks (if editing existing task) — the assignee can tick these */}
          {isEditing && task && (
            <div className="space-y-3 pt-2 border-t border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <CheckSquare size={14} className="text-indigo-400" />
                  Subtasks Checklist
                </span>
                <span className="text-xs font-mono text-slate-400">
                  {liveTask!.subtasks.filter(st => st.completed).length}/{liveTask!.subtasks.length} Completed
                </span>
              </div>

              {/* Subtask list */}
              <div className="space-y-1.5">
                {liveTask!.subtasks.map(st => (
                  <div
                    key={st.id}
                    onClick={() => canWorkOnTask && toggleSubtask(task.id, st.id)}
                    className={`flex items-center gap-2.5 p-2 rounded-lg bg-slate-950/70 border border-slate-800 text-xs ${canWorkOnTask ? 'hover:border-slate-700 cursor-pointer' : 'opacity-80'}`}
                  >
                    <input
                      type="checkbox"
                      checked={st.completed}
                      onChange={() => {}} // handled by parent onClick
                      disabled={!canWorkOnTask}
                      className="rounded bg-slate-800 border-slate-700 text-indigo-500 focus:ring-0"
                    />
                    <span className={st.completed ? 'line-through text-slate-500' : 'text-slate-200'}>
                      {st.title}
                    </span>
                  </div>
                ))}
              </div>

              {/* Add subtask input (admin / lead only) */}
              {!isViewer && <div className="flex gap-2">
                <input
                  type="text"
                  value={newSubtaskTitle}
                  onChange={(e) => setNewSubtaskTitle(e.target.value)}
                  placeholder="Add a new checklist subtask..."
                  className="flex-1 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddSubtask(e);
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={handleAddSubtask}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 flex items-center gap-1"
                >
                  <Plus size={13} />
                  <span>Add</span>
                </button>
              </div>}
            </div>
          )}

          {/* Activity / Comments Stream (if editing) */}
          {isEditing && task && (
            <div className="space-y-3 pt-2 border-t border-slate-800">
              <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <MessageSquare size={14} className="text-cyan-400" />
                Comments & Activity ({liveTask!.comments.length})
              </span>

              <div className="space-y-2.5 max-h-48 overflow-y-auto pr-1">
                {liveTask!.comments.map(c => (
                  <div key={c.id} className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs space-y-1">
                    <div className="flex items-center justify-between text-slate-400">
                      <div className="flex items-center gap-2">
                        <img src={c.userAvatar} alt={c.userName} className="w-4 h-4 rounded-full object-cover" />
                        <span className="font-semibold text-white">{c.userName}</span>
                      </div>
                      <span className="text-[10px] font-mono text-slate-500">
                        {new Date(c.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <p className="text-slate-300 pl-6 leading-relaxed">
                      {c.content}
                    </p>
                  </div>
                ))}
              </div>

              {/* Add comment box */}
              {canWorkOnTask && <div className="flex gap-2">
                <input
                  type="text"
                  value={newCommentText}
                  onChange={(e) => setNewCommentText(e.target.value)}
                  placeholder="Leave a comment or update for the team..."
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:ring-1 focus:ring-cyan-500"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddComment(e);
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={handleAddComment}
                  className="px-3 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold flex items-center gap-1 transition-colors"
                >
                  <Send size={13} />
                  <span>Send</span>
                </button>
              </div>}
            </div>
          )}

          {/* Modal Footer Buttons */}
          <div className="pt-4 border-t border-slate-800 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 transition-colors"
            >
              Cancel
            </button>
            {!isViewer && <button
              type="submit"
              disabled={blocked}
              title={blocked ? 'This person already has too much work' : undefined}
              className="px-5 py-2 rounded-xl text-xs font-semibold text-white shadow-lg transition-all hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
              style={{
                background: `linear-gradient(135deg, ${activeTenant.primaryColor}, ${activeTenant.accentColor || activeTenant.primaryColor})`,
              }}
            >
              {isEditing ? 'Save Changes' : 'Create Task'}
            </button>}
          </div>
        </form>
      </div>
    </div>
  );
};
