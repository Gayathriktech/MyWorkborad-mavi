import React, { useState } from 'react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { UserRole } from '../../types';
import { roleLabel } from '../layout/Header';
import { Users, UserPlus, ArrowRightLeft, Clock, FolderPlus, ShieldCheck, Mail } from 'lucide-react';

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
    inviteUser, updateUserRole, reassignAllTasks,
    tenantProjects, projectMembers, setProjectMember, createProject,
  } = useWorkspace();

  const [panel, setPanel] = useState<'none' | 'invite' | 'reassign' | 'project'>('none');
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

  // Reassign
  const [fromUserId, setFromUserId] = useState('');
  const [toUserId, setToUserId] = useState('');

  const canManageProject = (projectId: string) =>
    isAdmin || (isLead && tenantProjects.find(p => p.id === projectId)?.leadId === currentUser?.id);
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
    const p = await createProject(projName.trim(), projDesc.trim());
    setBusy(false);
    if (p) { setPanel('none'); setProjName(''); setProjDesc(''); }
  };

  const stats = tenantUsers.map(user => {
    const open = tenantTasks.filter(t => t.assigneeId === user.id && t.status !== 'done');
    const points = open.reduce((s, t) => s + t.storyPoints, 0);
    return { user, count: open.length, points, load: points > 15 ? 'overloaded' : points >= 8 ? 'balanced' : 'available' };
  });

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
              ? 'Invite people, set their role, and choose which projects each person can see.'
              : 'Create projects and choose who can see the projects you lead.'}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {isAdmin && (
            <button onClick={() => setPanel('reassign')} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700 border border-slate-700">
              <ArrowRightLeft size={14} className="text-amber-400" /> Reassign tasks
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
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setPanel('none')} className="px-3 py-1.5 text-xs text-slate-400 hover:text-white">Cancel</button>
            <button disabled={busy} className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-cyan-700 hover:bg-cyan-600 disabled:opacity-60">Create project</button>
          </div>
        </form>
      )}

      {panel === 'reassign' && isAdmin && (
        <form onSubmit={e => { e.preventDefault(); if (fromUserId && toUserId && fromUserId !== toUserId) { reassignAllTasks(fromUserId, toUserId); setPanel('none'); } }}
          className="p-4 rounded-2xl bg-slate-900 border border-slate-700 space-y-3 max-w-lg">
          <h3 className="text-sm font-bold text-white flex items-center gap-2"><ArrowRightLeft size={16} className="text-amber-400" /> Move all tasks from one person to another</h3>
          <div className="grid grid-cols-2 gap-3">
            <select value={fromUserId} onChange={e => setFromUserId(e.target.value)} className={field}>
              <option value="">From…</option>
              {tenantUsers.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
            <select value={toUserId} onChange={e => setToUserId(e.target.value)} className={field}>
              <option value="">To…</option>
              {tenantUsers.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPanel('none')} className="px-3 py-1.5 text-xs text-slate-400 hover:text-white">Cancel</button>
            <button disabled={!fromUserId || !toUserId || fromUserId === toUserId} className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-amber-600 hover:bg-amber-500 disabled:opacity-50">Move tasks</button>
          </div>
        </form>
      )}

      {/* Project access matrix */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-2"><ShieldCheck size={16} className="text-emerald-400" /> Who can see which project</h3>
        {managedProjects.length === 0 ? (
          <p className="text-xs text-slate-400">No projects yet. Click <b>New project</b> to create the first one.</p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-800">
            <table className="w-full text-xs">
              <thead className="bg-slate-900 text-slate-400">
                <tr>
                  <th className="text-left px-3 py-2 font-semibold">Person</th>
                  {managedProjects.map(p => <th key={p.id} className="px-3 py-2 font-semibold text-center whitespace-nowrap">{p.name}</th>)}
                </tr>
              </thead>
              <tbody>
                {tenantUsers.map(u => (
                  <tr key={u.id} className="border-t border-slate-800">
                    <td className="px-3 py-2 text-white whitespace-nowrap">{u.name} <RoleBadge role={u.role} /></td>
                    {managedProjects.map(p => {
                      const lead = p.leadId === u.id;
                      return (
                        <td key={p.id} className="px-3 py-2 text-center">
                          {u.role === 'admin' ? (
                            <span className="text-[10px] text-slate-500">sees all</span>
                          ) : lead ? (
                            <span className="text-[10px] text-blue-300">lead</span>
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
        <h3 className="text-sm font-bold text-white flex items-center gap-2"><Clock size={16} className="text-slate-400" /> People & workload</h3>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {stats.map(({ user, count, points, load }) => (
            <div key={user.id} className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <img src={user.avatar} alt={user.name} className="w-11 h-11 rounded-xl object-cover border border-slate-700" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white flex items-center gap-2">{user.name} <RoleBadge role={user.role} /></div>
                    <div className="text-xs text-slate-400 truncate">{[user.title, user.department].filter(Boolean).join(' • ')}</div>
                    {user.email && <div className="text-[10px] font-mono text-slate-500 mt-0.5 truncate">{user.email}</div>}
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
                  <span>{count} open tasks ({points} pts)</span>
                  <span className={`text-[10px] font-mono px-2 py-0.5 rounded ${load === 'overloaded' ? 'bg-rose-500/20 text-rose-300' : load === 'balanced' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-blue-500/20 text-blue-300'}`}>
                    {load.toUpperCase()}
                  </span>
                </div>
                <div className="w-full bg-slate-950 h-2 rounded-full overflow-hidden">
                  <div className={`h-full rounded-full ${load === 'overloaded' ? 'bg-rose-500' : load === 'balanced' ? 'bg-emerald-400' : 'bg-indigo-500'}`} style={{ width: `${Math.min(100, (points / 16) * 100)}%` }} />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
