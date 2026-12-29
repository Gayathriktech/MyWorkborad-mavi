import React, { useState } from 'react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { UserRole } from '../../types';
import { roleLabel } from '../layout/Header';
import { Users, UserPlus, ArrowRightLeft, Clock, FolderPlus, ShieldCheck, Mail, Layers, Trash2, Gauge } from 'lucide-react';
import { useConfirm } from '../common/ConfirmDialog';

const field = 'w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white';

const RoleBadge: React.FC<{ role: UserRole }> = ({ role }) =>
  role === 'user' ? null : (
    <span className={`text-[9px] px-1.5 py-0.5 rounded font-mono ${role === 'admin' ? 'bg-purple-500/20 text-purple-300' : 'bg-blue-500/20 text-blue-300'}`}>
      {roleLabel(role)}
    </span>
  );

export const TeamManagement: React.FC = () => {
  const {
    tenantUsers, activeTenant, tenantTasks, currentUser, isAdmin, isLead,
    inviteUser, updateUserRole, reassignAllTasks, reassignTasks,
    tenantProjects, projectMembers, setProjectMember, createProject, setProjectTeam,
    teams, createTeam, updateTeam, deleteTeam, setTeamMember, updateWorkloadSettings,
  } = useWorkspace();
  const confirmDialog = useConfirm();

  const [panel, setPanel] = useState<'none' | 'invite' | 'reassign' | 'project' | 'team'>('none');
  const [busy, setBusy] = useState(false);

  // Invite form
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('user');
  const [department, setDepartment] = useState('');
  const [title, setTitle] = useState('');
  const [usePassword, setUsePassword] = useState(true);
  const [tempPassword, setTempPassword] = useState('');

  // Project form
  const [projName, setProjName] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [projTeam, setProjTeam] = useState('');

  // Team form
  const [teamName, setTeamName] = useState('');
  const [teamLead, setTeamLead] = useState('');

  // Workload settings
  const limit = activeTenant.maxPointsPerPerson ?? 5;
  const [limitInput, setLimitInput] = useState(String(limit));
  const [backlogDaysInput, setBacklogDaysInput] = useState(String(activeTenant.backlogAlertDays ?? 7));

  // Reassign
  const [fromUserId, setFromUserId] = useState('');
  const [toUserId, setToUserId] = useState('');
  const [pickedTasks, setPickedTasks] = useState<string[]>([]);

  const myTeams = teams.filter(t => t.leadId === currentUser?.id);
  const canManageProject = (projectId: string) => {
    if (isAdmin) return true;
    const p = tenantProjects.find(x => x.id === projectId);
    return isLead && !!p && (p.leadId === currentUser?.id || myTeams.some(t => t.id === p.teamId));
  };
  const teamName_ = (id?: string) => teams.find(t => t.id === id)?.name;
  const managedProjects = tenantProjects.filter(p => canManageProject(p.id));
  const isMember = (projectId: string, userId: string) =>
    projectMembers.some(m => m.projectId === projectId && m.userId === userId) ||
    tenantProjects.find(p => p.id === projectId)?.leadId === userId;

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    if (usePassword && tempPassword.length < 8) { return; }
    const ok = await inviteUser({ email: email.trim(), name: name.trim(), role, department, title, password: usePassword ? tempPassword : undefined });
    setBusy(false);
    if (ok) {
      setPanel('none');
      setName(''); setEmail(''); setTitle(''); setDepartment(''); setRole('user'); setTempPassword('');
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projName.trim()) return;
    setBusy(true);
    const p = await createProject(projName.trim(), projDesc.trim(), undefined, projTeam || undefined);
    setBusy(false);
    if (p) { setPanel('none'); setProjName(''); setProjDesc(''); setProjTeam(''); }
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamName.trim()) return;
    setBusy(true);
    const ok = await createTeam(teamName.trim(), teamLead || undefined);
    setBusy(false);
    if (ok) { setPanel('none'); setTeamName(''); setTeamLead(''); }
  };

  const removeTeam = async (teamId: string) => {
    const t = teams.find(x => x.id === teamId);
    const n = tenantProjects.filter(p => p.teamId === teamId).length;
    const ok = await confirmDialog({
      title: `Delete team ${t?.name}?`,
      message: `Its ${n} project${n === 1 ? '' : 's'}, tasks and people are kept; they just won't belong to a team anymore.`,
      confirmLabel: 'Delete team',
      danger: true,
    });
    if (ok) await deleteTeam(teamId);
  };

  const saveWorkload = (e: React.FormEvent) => {
    e.preventDefault();
    const max = Math.max(1, Math.round(Number(limitInput) || 0));
    const days = Math.max(1, Math.round(Number(backlogDaysInput) || 0));
    updateWorkloadSettings({ maxPointsPerPerson: max, backlogAlertDays: days });
  };

  const leaders = tenantUsers.filter(u => u.role !== 'user');

  // Reassign: open story points per person, least busy first.
  const openPts = (id: string) => tenantTasks.filter(t => t.assigneeId === id && t.status !== 'done').reduce((s, t) => s + (t.storyPoints || 0), 0);
  const peopleByLoad = [...tenantUsers].sort((a, b) => openPts(a.id) - openPts(b.id) || a.name.localeCompare(b.name));
  // The From person's unfinished tasks; the admin ticks which ones to move.
  const fromTasks = fromUserId ? tenantTasks.filter(t => t.assigneeId === fromUserId && t.status !== 'done') : [];
  const movingPts = fromTasks.filter(t => pickedTasks.includes(t.id)).reduce((s, t) => s + (t.storyPoints || 0), 0);
  const wouldOverload = (id: string) => openPts(id) + movingPts > limit;

  // Admin sees everyone; a Team Lead sees the people in their team(s).
  const myTeamMemberIds = new Set(myTeams.flatMap(t => t.memberIds));
  const visiblePeople = isAdmin ? tenantUsers : tenantUsers.filter(u => myTeamMemberIds.has(u.id) || u.id === currentUser?.id);
  const stats = visiblePeople.map(user => {
    const open = tenantTasks.filter(t => t.assigneeId === user.id && t.status !== 'done');
    const points = open.reduce((s, t) => s + t.storyPoints, 0);
    return { user, count: open.length, points, load: points > limit ? 'overloaded' : points >= Math.ceil(limit * 0.6) ? 'busy' : 'available' };
  });
  const teamsOf = (userId: string) => teams.filter(t => t.memberIds.includes(userId)).map(t => t.name);

  // ----- Users and Team Leads without project rights: names only -----------
  if (!isAdmin && !isLead) {
    return (
      <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-slate-950">
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
            <Users size={22} className="text-indigo-400" /> Team
          </h2>
          <p className="text-xs text-slate-400 mt-1">People in {activeTenant.name}.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {tenantUsers.map(u => (
            <div key={u.id} className="flex items-center gap-3 p-3 rounded-xl bg-slate-900/70 border border-slate-800">
              <img src={u.avatar} alt={u.name} className="w-9 h-9 rounded-lg object-cover" />
              <div className="min-w-0">
                <div className="text-sm font-semibold text-white truncate flex items-center gap-1.5">{u.name} <RoleBadge role={u.role} /></div>
                <div className="text-[11px] text-slate-400 truncate">{[u.title, u.department].filter(Boolean).join(' • ')}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ----- Admin / Team Lead -------------------------------------------------
  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-8 bg-slate-950">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h2 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
              <Users size={22} className="text-indigo-400" /> {isAdmin ? 'Team & Access' : 'Team'}
            </h2>
            <span className="text-xs px-2 py-0.5 rounded-md bg-purple-500/20 text-purple-300 border border-purple-500/30 font-mono">
              {roleLabel(currentUser?.role)} controls
            </span>
          </div>
          <p className="text-xs text-slate-400">
            {isAdmin
              ? 'Invite people, group them into teams, and choose which projects each person can see.'
              : 'Your team, their workload, and who can see the projects you lead.'}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {isAdmin && (
            <button onClick={() => setPanel('reassign')} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700 border border-slate-700">
              <ArrowRightLeft size={14} className="text-amber-400" /> Reassign tasks
            </button>
          )}
          {isAdmin && (
            <button onClick={() => setPanel('team')} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700 border border-slate-700">
              <Layers size={14} className="text-violet-400" /> New team
            </button>
          )}
          <button onClick={() => setPanel('project')} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700 border border-slate-700">
            <FolderPlus size={14} className="text-cyan-400" /> New project
          </button>
          {isAdmin && (
            <button onClick={() => setPanel('invite')} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 shadow-md">
              <UserPlus size={14} /> Invite person
            </button>
          )}
        </div>
      </div>

      {/* Open form on the left, Teams on the right (side by side on wide screens) */}
      <div className={panel !== 'none' ? 'grid grid-cols-1 xl:grid-cols-2 gap-6 items-start' : ''}>
        {panel !== 'none' && (
          <div className="space-y-4 min-w-0">
          {panel === 'invite' && isAdmin && (
            <form onSubmit={handleInvite} className="p-5 rounded-2xl bg-slate-900 border border-slate-700 space-y-3 max-w-xl">
              <h3 className="text-sm font-bold text-white flex items-center gap-2"><Mail size={16} className="text-indigo-400" /> Add someone to {activeTenant.name}</h3>
              <p className="text-[11px] text-slate-400">They only see what their role allows.</p>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block text-xs text-slate-400 mb-1">Full name</label><input required value={name} onChange={e => setName(e.target.value)} className={field} /></div>
                <div><label className="block text-xs text-slate-400 mb-1">Email</label><input required type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder={`name@${activeTenant.domain}`} className={field} /></div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Role</label>
                  <select value={role} onChange={e => setRole(e.target.value as UserRole)} className={field}>
                    <option value="user">User</option>
                    <option value="lead">Team Lead</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
                <div><label className="block text-xs text-slate-400 mb-1">Department</label><input value={department} onChange={e => setDepartment(e.target.value)} placeholder="e.g. Science" className={field} /></div>
                <div><label className="block text-xs text-slate-400 mb-1">Title</label><input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Teacher" className={field} /></div>
              </div>
              <div className="rounded-xl border border-slate-700 p-3 space-y-2">
                <label className="flex items-center gap-2 text-xs text-white">
                  <input type="radio" checked={usePassword} onChange={() => setUsePassword(true)} className="accent-indigo-500" />
                  Set a temporary password now (no email; you share it with them)
                </label>
                {usePassword && (
                  <input type="text" value={tempPassword} onChange={e => setTempPassword(e.target.value)} placeholder="Temporary password, 8+ characters" minLength={8} required className={field} autoComplete="off" />
                )}
                <label className="flex items-center gap-2 text-xs text-white">
                  <input type="radio" checked={!usePassword} onChange={() => setUsePassword(false)} className="accent-indigo-500" />
                  Send an invite email (limited to a few per hour)
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setPanel('none')} className="px-3 py-1.5 text-xs text-slate-400 hover:text-white">Cancel</button>
                <button disabled={busy} className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60">{busy ? 'Saving…' : usePassword ? 'Add person' : 'Send invite'}</button>
              </div>
            </form>
          )}
  
          {panel === 'project' && (
            <form onSubmit={handleCreateProject} className="p-5 rounded-2xl bg-slate-900 border border-slate-700 space-y-3 max-w-xl">
              <h3 className="text-sm font-bold text-white flex items-center gap-2"><FolderPlus size={16} className="text-cyan-400" /> New project</h3>
              <p className="text-[11px] text-slate-400">You'll be its lead. Then tick who can see it in the table below.</p>
              <div><label className="block text-xs text-slate-400 mb-1">Name</label><input required value={projName} onChange={e => setProjName(e.target.value)} placeholder="e.g. Class 10 Science" className={field} /></div>
              <div><label className="block text-xs text-slate-400 mb-1">Description</label><input value={projDesc} onChange={e => setProjDesc(e.target.value)} className={field} /></div>
              {(isAdmin ? teams : myTeams).length > 0 && (
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Team</label>
                  <select value={projTeam} onChange={e => setProjTeam(e.target.value)} className={field}>
                    {isAdmin && <option value="">No team</option>}
                    {!isAdmin && <option value="">Choose your team…</option>}
                    {(isAdmin ? teams : myTeams).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setPanel('none')} className="px-3 py-1.5 text-xs text-slate-400 hover:text-white">Cancel</button>
                <button disabled={busy} className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-cyan-700 hover:bg-cyan-600 disabled:opacity-60">Create project</button>
              </div>
            </form>
          )}
  
          {panel === 'reassign' && isAdmin && (
            <form onSubmit={async e => {
                e.preventDefault();
                if (!fromUserId || !toUserId || fromUserId === toUserId || !pickedTasks.length || wouldOverload(toUserId)) return;
                if (await reassignTasks(pickedTasks, toUserId)) { setPanel('none'); setPickedTasks([]); setFromUserId(''); setToUserId(''); }
              }}
              className="p-4 rounded-2xl bg-slate-900 border border-slate-700 space-y-3 max-w-xl">
              <h3 className="text-sm font-bold text-white flex items-center gap-2"><ArrowRightLeft size={16} className="text-amber-400" /> Move tasks from one person to another</h3>
              <p className="text-[11px] text-slate-400">Pick a person, tick the tasks to move, then pick who gets them. People are listed from least to most open story points; anyone who would go over {limit} points can't be picked.</p>
              <div className="grid grid-cols-2 gap-3">
                <select value={fromUserId} onChange={e => { setFromUserId(e.target.value); setPickedTasks([]); if (e.target.value === toUserId) setToUserId(''); }} className={field}>
                  <option value="">From…</option>
                  {peopleByLoad.map(u => <option key={u.id} value={u.id}>{u.name} · {openPts(u.id)} pts</option>)}
                </select>
                <select value={toUserId} onChange={e => setToUserId(e.target.value)} className={field}>
                  <option value="">To…</option>
                  {peopleByLoad.filter(u => u.id !== fromUserId).map(u => (
                    <option key={u.id} value={u.id} disabled={wouldOverload(u.id)}>
                      {u.name} · {openPts(u.id)} pts{wouldOverload(u.id) ? ' (would be over the limit)' : ''}
                    </option>
                  ))}
                </select>
              </div>
              {fromUserId && (
                <div className="rounded-xl border border-slate-800 bg-slate-950/60">
                  <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800 text-[11px] text-slate-400">
                    <span>{fromTasks.length ? `${pickedTasks.length} of ${fromTasks.length} task(s) selected · ${movingPts} pts` : 'This person has no unfinished tasks.'}</span>
                    {fromTasks.length > 0 && (
                      <button type="button" className="text-indigo-300 hover:text-white"
                        onClick={() => setPickedTasks(pickedTasks.length === fromTasks.length ? [] : fromTasks.map(t => t.id))}>
                        {pickedTasks.length === fromTasks.length ? 'Clear' : 'Select all'}
                      </button>
                    )}
                  </div>
                  <div className="max-h-56 overflow-y-auto divide-y divide-slate-800">
                    {fromTasks.map(t => (
                      <label key={t.id} className="flex items-center gap-3 px-3 py-2 text-xs cursor-pointer hover:bg-slate-900">
                        <input type="checkbox" className="accent-indigo-500 w-4 h-4" checked={pickedTasks.includes(t.id)}
                          onChange={e => setPickedTasks(prev => e.target.checked ? [...prev, t.id] : prev.filter(id => id !== t.id))} />
                        <span className="font-mono text-slate-400 shrink-0">{t.key}</span>
                        <span className="text-slate-200 truncate flex-1">{t.title}</span>
                        <span className="text-[10px] text-slate-500 shrink-0">{tenantProjects.find(p => p.id === t.projectId)?.name}</span>
                        <span className="w-6 h-5 rounded-md bg-slate-800 text-[10px] flex items-center justify-center font-mono text-slate-300 shrink-0">{t.storyPoints}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
              {toUserId && wouldOverload(toUserId) && (
                <p className="text-[11px] text-red-300">{tenantUsers.find(u => u.id === toUserId)?.name} would have {openPts(toUserId) + movingPts} pts (limit {limit}). Untick some tasks or pick someone else.</p>
              )}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => { setPanel('none'); setPickedTasks([]); }} className="px-3 py-1.5 text-xs text-slate-400 hover:text-white">Cancel</button>
                <button disabled={!fromUserId || !toUserId || fromUserId === toUserId || !pickedTasks.length || wouldOverload(toUserId)} className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-amber-600 hover:bg-amber-500 disabled:opacity-50">
                  Move {pickedTasks.length || ''} task{pickedTasks.length === 1 ? '' : 's'}
                </button>
              </div>
            </form>
          )}
  
          {panel === 'team' && isAdmin && (
            <form onSubmit={handleCreateTeam} className="p-5 rounded-2xl bg-slate-900 border border-slate-700 space-y-3 max-w-xl">
              <h3 className="text-sm font-bold text-white flex items-center gap-2"><Layers size={16} className="text-violet-400" /> New team</h3>
              <p className="text-[11px] text-slate-400">For example Sales, Administration or Class 10. Each team has its own projects, so its work doesn't mix with other teams.</p>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block text-xs text-slate-400 mb-1">Team name</label><input required value={teamName} onChange={e => setTeamName(e.target.value)} placeholder="e.g. Sales" className={field} /></div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Team Lead</label>
                  <select value={teamLead} onChange={e => setTeamLead(e.target.value)} className={field}>
                    <option value="">Choose later</option>
                    {leaders.map(u => <option key={u.id} value={u.id}>{u.name} ({roleLabel(u.role)})</option>)}
                  </select>
                </div>
              </div>
              <p className="text-[10px] text-slate-500">Only people with the Team Lead or Admin role can lead a team. Change someone's role in "People & workload" below.</p>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setPanel('none')} className="px-3 py-1.5 text-xs text-slate-400 hover:text-white">Cancel</button>
                <button disabled={busy} className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-violet-700 hover:bg-violet-600 disabled:opacity-60">Create team</button>
              </div>
            </form>
          )}
          </div>
        )}
        {/* Teams */}
        {(isAdmin || myTeams.length > 0) && (
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2"><Layers size={16} className="text-violet-400" /> {isAdmin ? 'Teams' : 'My team'}</h3>
            {(isAdmin ? teams : myTeams).length === 0 ? (
              <p className="text-xs text-slate-400">No teams yet. Click <b>New team</b> to create one, e.g. Sales or Administration.</p>
            ) : (
              <div className={`grid grid-cols-1 gap-4 ${panel !== 'none' ? '' : 'lg:grid-cols-2'}`}>
                {(isAdmin ? teams : myTeams).map(t => {
                  const teamProjects = tenantProjects.filter(p => p.teamId === t.id);
                  return (
                    <div key={t.id} className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-white">{t.name}</div>
                          <div className="text-[11px] text-slate-400">{t.memberIds.length} people · {teamProjects.length} project{teamProjects.length === 1 ? '' : 's'}</div>
                        </div>
                        <div className="flex items-center gap-2">
                          {isAdmin ? (
                            <select value={t.leadId || ''} onChange={e => updateTeam(t.id, { leadId: e.target.value })} className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-[11px] text-slate-200" title="Team Lead">
                              <option value="">No lead</option>
                              {leaders.map(u => <option key={u.id} value={u.id}>Lead: {u.name}</option>)}
                            </select>
                          ) : (
                            <span className="text-[11px] text-blue-300">You lead this team</span>
                          )}
                          {isAdmin && (
                            <button type="button" onClick={() => removeTeam(t.id)} className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 bg-slate-800 hover:bg-red-950/40 border border-slate-700" title="Delete team" aria-label={`Delete team ${t.name}`}>
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                      {teamProjects.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {teamProjects.map(p => <span key={p.id} className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">{p.name}</span>)}
                        </div>
                      )}
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-1.5">{isAdmin ? 'Members (click to add or remove)' : 'Members'}</div>
                        <div className="flex flex-wrap gap-1.5">
                          {(isAdmin ? tenantUsers : tenantUsers.filter(u => t.memberIds.includes(u.id))).map(u => {
                            const inTeam = t.memberIds.includes(u.id);
                            return (
                              <button
                                key={u.id}
                                type="button"
                                disabled={!isAdmin || u.id === t.leadId}
                                onClick={() => setTeamMember(t.id, u.id, !inTeam)}
                                className={`px-2.5 py-1 rounded-full text-[11px] border transition-colors ${inTeam ? 'bg-violet-600/30 border-violet-500/60 text-violet-100' : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-white'} disabled:cursor-default`}
                                title={u.id === t.leadId ? 'Team Lead' : inTeam ? 'Remove from team' : 'Add to team'}
                              >
                                {inTeam ? '✓ ' : ''}{u.name}{u.id === t.leadId ? ' (lead)' : ''}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Workload settings */}
      {isAdmin && (
        <form onSubmit={saveWorkload} className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-3 max-w-2xl">
          <h3 className="text-sm font-bold text-white flex items-center gap-2"><Gauge size={16} className="text-amber-400" /> Workload rules</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Max open story points per person</label>
              <input type="number" min={1} max={100} value={limitInput} onChange={e => setLimitInput(e.target.value)} className={field} />
              <p className="text-[10px] text-slate-500 mt-1">Above this, the person shows as overloaded and you get a warning when giving them more work.</p>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Highlight Backlog tasks older than (days)</label>
              <input type="number" min={1} max={365} value={backlogDaysInput} onChange={e => setBacklogDaysInput(e.target.value)} className={field} />
              <p className="text-[10px] text-slate-500 mt-1">Tasks waiting longer than this get an orange "waiting" tag so they aren't forgotten.</p>
            </div>
          </div>
          <div className="flex justify-end">
            <button className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-amber-600 hover:bg-amber-500">Save rules</button>
          </div>
        </form>
      )}

      {/* Project access matrix */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-2"><ShieldCheck size={16} className="text-emerald-400" /> Who can see which project</h3>
        <p className="text-[11px] text-slate-400">People in a project's team can open it automatically (<span className="text-violet-300">✓ team</span>). Tick a box to give someone outside the team access too.</p>
        {managedProjects.length === 0 ? (
          <p className="text-xs text-slate-400">No projects yet. Click <b>New project</b> to create the first one.</p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-800">
            <table className="w-full text-xs">
              <thead className="bg-slate-900 text-slate-400">
                <tr>
                  <th className="text-left px-3 py-2 font-semibold">Person</th>
                  {managedProjects.map(p => (
                    <th key={p.id} className="px-3 py-2 font-semibold text-center whitespace-nowrap align-top">
                      <div>{p.name}</div>
                      {isAdmin && teams.length > 0 ? (
                        <select value={p.teamId || ''} onChange={e => setProjectTeam(p.id, e.target.value)} className="mt-1 px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-[10px] font-normal text-slate-300" title="Team that owns this project">
                          <option value="">No team</option>
                          {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                        </select>
                      ) : p.teamId ? (
                        <div className="text-[10px] font-normal text-violet-300">{teamName_(p.teamId)}</div>
                      ) : null}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visiblePeople.map(u => (
                  <tr key={u.id} className="border-t border-slate-800">
                    <td className="px-3 py-2 text-white whitespace-nowrap">{u.name} <RoleBadge role={u.role} /></td>
                    {managedProjects.map(p => {
                      const lead = p.leadId === u.id;
                      const viaTeam = !!p.teamId && !!teams.find(t => t.id === p.teamId)?.memberIds.includes(u.id);
                      return (
                        <td key={p.id} className="px-3 py-2 text-center">
                          {u.role === 'admin' ? (
                            <span className="text-[10px] text-slate-500">sees all</span>
                          ) : lead ? (
                            <span className="text-[10px] text-blue-300">lead</span>
                          ) : viaTeam ? (
                            <span className="text-[10px] text-violet-300" title={`In the ${teamName_(p.teamId)} team, which owns this project`}>✓ team</span>
                          ) : (
                            <input type="checkbox" checked={isMember(p.id, u.id)} onChange={e => setProjectMember(p.id, u.id, e.target.checked)} className="accent-indigo-500 w-4 h-4" />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* People & workload */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-2"><Clock size={16} className="text-slate-400" /> {isAdmin ? 'People & workload' : 'My team & workload'}</h3>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {stats.map(({ user, count, points, load }) => (
            <div key={user.id} className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <img src={user.avatar} alt={user.name} className="w-11 h-11 rounded-xl object-cover border border-slate-700" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white flex items-center gap-2">{user.name} <RoleBadge role={user.role} /></div>
                    <div className="text-xs text-slate-400 truncate">{[user.title, user.department].filter(Boolean).join(' • ')}</div>
                    {user.email && <div className="text-[10px] font-mono text-slate-500 mt-0.5 truncate">{user.email}{user.phone ? ` · ${user.phone}` : ''}</div>}
                    {teamsOf(user.id).length > 0 && <div className="text-[10px] text-violet-300 mt-0.5 truncate">{teamsOf(user.id).join(', ')}</div>}
                  </div>
                </div>
                {isAdmin && user.id !== currentUser?.id && (
                  <select value={user.role} onChange={e => updateUserRole(user.id, e.target.value as UserRole)} className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-800 text-[10px] text-slate-300">
                    <option value="user">User</option>
                    <option value="lead">Team Lead</option>
                    <option value="admin">Admin</option>
                  </select>
                )}
              </div>
              <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>{count} open tasks · {points} of {limit} pts</span>
                  <span className={`text-[10px] font-mono px-2 py-0.5 rounded ${load === 'overloaded' ? 'bg-rose-500/20 text-rose-300' : load === 'busy' ? 'bg-amber-500/20 text-amber-300' : 'bg-emerald-500/20 text-emerald-300'}`}>
                    {load.toUpperCase()}
                  </span>
                </div>
                <div className="w-full bg-slate-950 h-2 rounded-full overflow-hidden">
                  <div className={`h-full rounded-full ${load === 'overloaded' ? 'bg-rose-500' : load === 'busy' ? 'bg-amber-400' : 'bg-emerald-400'}`} style={{ width: `${Math.min(100, (points / limit) * 100)}%` }} />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
