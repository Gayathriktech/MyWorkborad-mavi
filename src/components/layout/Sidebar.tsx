import React, { useRef } from 'react';
import { useConfirm } from '../common/ConfirmDialog';
import { sprintProgress } from '../../lib/progress';
import { todayStr } from '../../lib/deadline';
import { useWorkspace } from '../../context/WorkspaceContext';
import { ActiveView } from '../../types';
import { 
  Kanban, 
  ListTodo, 
  Table, 
  FileText, 
  Users, 
  Palette, 
  Flame, 
  Download, 
  Upload, 
  CalendarCheck,
  Clock
} from 'lucide-react';

export const Sidebar: React.FC = () => {
  const { 
    activeView, 
    setActiveView, 
    activeTenant, 
    tenantTasks,
    activeProject,
    tenantMeetingNotes, 
    activeSprint,
    exportDatabaseJSON,
    importBackupJSON,
    isAdmin,
  } = useWorkspace();
  const confirmDialog = useConfirm();
  const fileInput = useRef<HTMLInputElement>(null);

  const onPickBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const ok = await confirmDialog({
      title: 'Import this backup?',
      message: `"${file.name}" will add back any tasks, meetings, sprints and projects that are missing. Nothing that is already here will be changed or deleted.`,
      confirmLabel: 'Import',
    });
    if (ok) await importBackupJSON(file);
  };

  const navItems: { id: ActiveView; label: string; icon: React.FC<{ size?: number; className?: string }>; count?: number }[] = [
    { id: 'board', label: 'Kanban Board', icon: Kanban, count: tenantTasks.filter(t => t.projectId === activeProject.id).length },
    { id: 'backlog', label: 'Backlog & Sprints', icon: ListTodo },
    { id: 'table', label: 'Table / List', icon: Table },
    { id: 'notes', label: 'Meetings & Notes', icon: FileText, count: tenantMeetingNotes.length },
    { id: 'team', label: isAdmin ? 'Team & Access' : 'Team', icon: Users },
    { id: 'timesheet', label: 'Timesheet', icon: Clock },
    ...(isAdmin ? [{ id: 'brand' as ActiveView, label: 'Brand & Logo', icon: Palette }] : []),
  ];

  // Calculate active sprint progress
  const sprintTasks = activeSprint ? tenantTasks.filter(t => t.sprintId === activeSprint.id) : [];
  const doneSprintTasks = sprintTasks.filter(t => t.status === 'done');
  // Progress counts every column: Backlog 0%, To Do 10%, In Progress 40%, Review 70%, Done 100%.
  const sprintPercent = sprintProgress(sprintTasks);
  const sprintEnded = !!activeSprint && activeSprint.endDate < todayStr();

  return (
    <aside className="w-64 border-r border-slate-800 bg-slate-900/60 backdrop-blur-md flex flex-col justify-between shrink-0 select-none hidden md:flex">
      
      {/* Top Navigation Links */}
      <div className="p-4 space-y-6">
        
        {/* Navigation Section */}
        <div>
          <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider px-3 mb-2">
            Workspaces & Execution
          </div>
          <nav className="space-y-1">
            {navItems.map(item => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveView(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                    isActive
                      ? 'text-white shadow-md'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                  }`}
                  style={{
                    backgroundColor: isActive ? `${activeTenant.primaryColor}25` : undefined,
                    borderColor: isActive ? `${activeTenant.primaryColor}66` : undefined,
                    borderWidth: isActive ? '1px' : '0px',
                  }}
                >
                  <div className="flex items-center gap-3">
                    <Icon 
                      size={16} 
                      className={isActive ? 'text-white' : 'text-slate-400'} 
                    />
                    <span className={isActive ? 'text-white font-semibold' : ''}>
                      {item.label}
                    </span>
                  </div>

                  {item.count !== undefined && (
                    <span 
                      className={`text-[10px] px-2 py-0.5 rounded-full font-mono ${
                        isActive 
                          ? 'bg-white/20 text-white' 
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Active Sprint Widget */}
        {activeSprint && (
          <div className="p-3 rounded-2xl bg-slate-950/70 border border-slate-800/80 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1">
                <Flame size={12} />
                Active Sprint
              </span>
              <span className="text-[10px] font-mono text-slate-400">
                {doneSprintTasks.length}/{sprintTasks.length} Done
              </span>
            </div>

            <div className="text-xs font-semibold text-slate-200 truncate" title={activeSprint.name}>
              {activeSprint.name}
            </div>

            {/* Progress Bar */}
            <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
              <div 
                className="h-full rounded-full transition-all duration-500"
                style={{ 
                  width: `${sprintPercent}%`,
                  backgroundColor: activeTenant.accentColor || '#06b6d4'
                }}
              />
            </div>

            <div className="text-[10px] text-slate-400 flex items-center justify-between">
              <span title="Backlog 0% · To Do 10% · In Progress 40% · Review 70% · Done 100%">Progress: {sprintPercent}%</span>
              <span className={sprintEnded ? 'text-rose-400 font-semibold' : ''} title={sprintEnded ? 'The sprint end date has passed. Complete it or change its dates.' : undefined}>
                {sprintEnded ? 'Ended' : 'Ends'}: {activeSprint.endDate}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Bottom: backup & footer */}
      <div className="p-4 border-t border-slate-800/80 space-y-3 bg-slate-950/40">
        {isAdmin && (
          <button
            onClick={exportDatabaseJSON}
            className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-medium border border-slate-700 transition-colors"
            title="Download a copy of all your organization's data"
          >
            <Download size={12} />
            <span>Download backup</span>
          </button>
        )}
        {isAdmin && (
          <>
            <input ref={fileInput} type="file" accept=".json,application/json" className="hidden" onChange={onPickBackup} />
            <button
              onClick={() => fileInput.current?.click()}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 text-[11px] font-medium border border-slate-700 transition-colors"
              title="Upload a backup file to restore missing data"
            >
              <Upload size={12} />
              <span>Import backup</span>
            </button>
          </>
        )}

        <div className="text-[10px] text-slate-500 flex items-center justify-between px-1">
          <span>{activeTenant.domain}</span>
          <span>My Workboard by MaVi</span>
        </div>
      </div>
    </aside>
  );
};
