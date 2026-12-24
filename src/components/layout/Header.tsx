import React, { useState } from 'react';
import { ProfileModal } from '../team/ProfileModal';
import { UserCircle } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { BrandLogo } from '../common/BrandLogo';
import { 
  Search, 
  Plus, 
  FileText, 
  Wifi, 
  WifiOff, 
  ChevronDown, 
  UserCheck, 
  LogOut, 
  Sparkles,
  ShieldAlert,
  Database,
  Building,
  Check
} from 'lucide-react';

interface HeaderProps {
  onOpenCreateTask: () => void;
  onOpenCreateMeeting: () => void;
}

export const roleLabel = (role?: string) =>
  role === 'admin' ? 'Admin' : role === 'lead' ? 'Team Lead' : 'User';

export const Header: React.FC<HeaderProps> = ({ onOpenCreateTask, onOpenCreateMeeting }) => {
  const {
    activeTenant,
    currentUser,
    activeProject,
    tenantProjects,
    teams,
    setActiveProject,
    tenantTasks,
    filters,
    setFilters,
    logout,
    isAdmin,
    isViewer,
    setActiveView,
    tenantUsers,
  } = useWorkspace();

  // Projects grouped by team (Sales, Administration, …), so work doesn't mix up.
  const projectGroups = [
    ...teams.map(t => ({ key: t.id, name: t.name, projects: tenantProjects.filter(p => p.teamId === t.id) })),
    { key: 'none', name: teams.length ? 'Other projects' : 'Projects', projects: tenantProjects.filter(p => !p.teamId || !teams.some(t => t.id === p.teamId)) },
  ].filter(g => g.projects.length > 0);

  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showProjectMenu, setShowProjectMenu] = useState(false);
  const [showOrgMenu, setShowOrgMenu] = useState(false);
  const [showProfile, setShowProfile] = useState(false);

  return (
    <header className="h-16 border-b border-slate-800 bg-slate-900/90 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
      
      {/* Left: Brand & Workspace Switcher */}
      <div className="flex items-center gap-3">
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowOrgMenu(v => !v)}
            className="flex items-center gap-2 p-1.5 -ml-1.5 rounded-xl hover:bg-slate-800/60 transition-colors"
            title="Organization profile"
          >
            <BrandLogo tenant={activeTenant} size="sm" showText={true} />
          </button>
          {showOrgMenu && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setShowOrgMenu(false)} />
              <div className="absolute left-0 mt-2 w-72 rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl p-4 z-50 space-y-3">
                <BrandLogo tenant={activeTenant} size="md" showText={true} />
                {activeTenant.tagline && <p className="text-xs text-slate-400">{activeTenant.tagline}</p>}
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                    <div className="text-slate-500">Domain</div>
                    <div className="text-white truncate">{activeTenant.domain || '—'}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                    <div className="text-slate-500">Task ID prefix</div>
                    <div className="text-white font-mono">{activeTenant.ticketPrefix}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                    <div className="text-slate-500">People</div>
                    <div className="text-white">{tenantUsers.length}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                    <div className="text-slate-500">Projects</div>
                    <div className="text-white">{tenantProjects.length}</div>
                  </div>
                </div>
                <div className="text-[11px] text-slate-400">
                  You are signed in as <span className="text-white">{currentUser?.name}</span> ({roleLabel(currentUser?.role)}).
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => { setActiveView('brand'); setShowOrgMenu(false); }}
                    className="w-full py-1.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500"
                  >
                    Edit name, logo & colours
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        {/* Project Selector Divider & Dropdown */}
        <div className="hidden lg:flex items-center gap-2 pl-3 border-l border-slate-800">
          <div className="relative">
            <button
              onClick={() => setShowProjectMenu(!showProjectMenu)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-800/70 hover:bg-slate-800 text-slate-300 border border-slate-700/60 transition-colors"
            >
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: activeProject?.color || activeTenant.primaryColor }} />
              <span className="truncate max-w-[150px]">{activeProject?.name || 'Project'}</span>
              <ChevronDown size={12} className="text-slate-400" />
            </button>

            {showProjectMenu && (
              <div 
                className="absolute top-full left-0 mt-2 w-64 bg-slate-900 border border-slate-700 rounded-xl shadow-xl p-1.5 z-50"
                onMouseLeave={() => setShowProjectMenu(false)}
              >
                <div className="px-2 py-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                  Your Projects
                </div>
                {projectGroups.map(group => (
                  <div key={group.key}>
                    {projectGroups.length > 1 && (
                      <div className="px-2 pt-2 pb-0.5 text-[10px] font-semibold text-violet-300">{group.name}</div>
                    )}
                    {group.projects.map(p => (
                  <button
                    key={p.id}
                    onClick={() => {
                      setActiveProject(p);
                      setShowProjectMenu(false);
                    }}
                    className={`w-full flex items-center justify-between p-2 rounded-lg text-left text-xs ${
                      p.id === activeProject.id ? 'bg-slate-800 text-white' : 'text-slate-300 hover:bg-slate-800/60'
                    }`}
                  >
                    <span className="truncate">{p.name}</span>
                    {(() => {
                      const all = tenantTasks.filter(t => t.projectId === p.id);
                      const open = all.filter(t => t.status !== 'done').length;
                      return (
                        <span
                          className="ml-2 shrink-0 text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-slate-950 border border-slate-700 text-slate-300"
                          title={`${open} open of ${all.length} tasks`}
                        >
                          {all.length} {all.length === 1 ? 'task' : 'tasks'}
                        </span>
                      );
                    })()}
                  </button>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Center Search Bar */}
      <div className="flex-1 max-w-md hidden md:block">
        <div className="relative">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={filters.search}
            onChange={(e) => setFilters(prev => ({ ...prev, search: e.target.value }))}
            placeholder="Search tasks and notes..."
            className="w-full pl-9 pr-4 py-1.5 rounded-xl bg-slate-950/70 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 transition-all"
          />
        </div>
      </div>

      {/* Right controls: account menu & quick actions */}
      <div className="flex items-center gap-2.5">
        
        {/* Quick User / Role Switcher for Sales & Demo testing */}
        <div className="relative">
          <button
            onClick={() => setShowUserMenu(!showUserMenu)}
            className="flex items-center gap-2 px-2 py-1 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700/60 transition-colors"
            title="Your account"
          >
            {currentUser?.avatar ? (
              <img
                src={currentUser.avatar}
                alt={currentUser.name}
                className="w-6 h-6 rounded-full object-cover border border-slate-600"
              />
            ) : (
              <div className="w-6 h-6 rounded-full bg-indigo-600 text-white flex items-center justify-center text-xs font-bold">
                {currentUser?.name?.[0] || 'U'}
              </div>
            )}
            <div className="hidden sm:block text-left">
              <div className="text-xs font-semibold text-white leading-tight truncate max-w-[100px]">
                {currentUser?.name?.split(' ')[0] || 'User'}
              </div>
              <div className="text-[10px] text-indigo-400 font-mono capitalize leading-tight">
                {roleLabel(currentUser?.role)}
              </div>
            </div>
            <ChevronDown size={12} className="text-slate-400" />
          </button>

          {/* User Selector Dropdown */}
          {showUserMenu && (
            <div 
              className="absolute right-0 top-full mt-2 w-64 bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl p-2 z-50 backdrop-blur-xl animate-in fade-in"
              onMouseLeave={() => setShowUserMenu(false)}
            >
              <div className="px-3 py-2 border-b border-slate-800">
                <div className="text-xs font-semibold text-white truncate">{currentUser?.name}</div>
                <div className="text-[11px] text-slate-400 truncate">{currentUser?.email}</div>
                <div className="text-[10px] text-indigo-400 font-mono mt-1">{roleLabel(currentUser?.role)} · {activeTenant.name}</div>
              </div>

              <button
                onClick={() => { setShowUserMenu(false); setShowProfile(true); }}
                className="w-full flex items-center gap-2 px-3 py-2 mt-1 text-xs text-slate-200 hover:bg-slate-800 rounded-xl transition-colors"
              >
                <UserCircle size={13} />
                <span>My profile</span>
              </button>

              <div className="pt-2 border-t border-slate-800 mt-1">
                <button
                  onClick={() => {
                    setShowUserMenu(false);
                    logout();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-red-400 hover:bg-red-950/30 rounded-xl transition-colors"
                >
                  <LogOut size={13} />
                  <span>Sign out</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Quick Action Buttons */}
        {!isViewer && (<>
        <button
          onClick={onOpenCreateMeeting}
          className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 transition-colors"
          title="Schedule a meeting or take notes"
        >
          <FileText size={14} className="text-cyan-400" />
          <span>Meeting</span>
        </button>

        <button
          onClick={onOpenCreateTask}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-white shadow-md transition-all hover:opacity-90 cursor-pointer"
          style={{
            background: `linear-gradient(135deg, ${activeTenant.primaryColor}, ${activeTenant.accentColor || activeTenant.primaryColor})`,
          }}
          title="Create a task"
        >
          <Plus size={15} />
          <span>New Task</span>
        </button>
        </>)}
      </div>
      {showProfile && <ProfileModal onClose={() => setShowProfile(false)} />}
    </header>
  );
};
