import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  Tenant,
  User,
  UserRole,
  Project,
  Team,
  Sprint,
  Task,
  TaskStatus,
  MeetingNote,
  ActionItem,
  ActiveView,
  FilterState,
} from '../types';
import { supabase } from '../lib/supabase';
import {
  toTenant, toUser, toProject, toSprint, toTask, fromTask, toMeeting, fromMeeting,
} from '../lib/mappers';

export interface ProjectMember { projectId: string; userId: string }

interface WorkspaceContextType {
  // Session
  session: Session | null;
  loading: boolean;
  noAccess: boolean; // signed in, but no profile (not invited)
  accessError: string | null; // technical reason, if loading the profile failed
  signOut: () => Promise<void>;
  reload: () => Promise<void>;

  // Organization
  activeTenant: Tenant;
  updateTenantBrand: (updated: Partial<Tenant>) => void;

  // Current user & team
  currentUser: User | null;
  isAdmin: boolean;
  isLead: boolean;
  isViewer: boolean; // role 'user': views what admins assign; can only move their own tasks
  tenantUsers: User[];
  inviteUser: (data: { email: string; name: string; role: UserRole; department: string; title: string; password?: string }) => Promise<boolean>;
  updateUserRole: (userId: string, role: UserRole) => void;
  updateMyProfile: (data: { name: string; title: string; department: string; phone: string }) => Promise<boolean>;
  reassignAllTasks: (fromUserId: string, toUserId: string) => void;
  reassignTasks: (taskIds: string[], toUserId: string) => Promise<boolean>;
  logout: () => void;

  // Navigation & projects
  activeView: ActiveView;
  setActiveView: (view: ActiveView) => void;
  activeProject: Project;
  hasProject: boolean;
  setActiveProject: (proj: Project) => void;
  tenantProjects: Project[];
  createProject: (name: string, description: string, clientName?: string, teamId?: string) => Promise<Project | null>;
  setProjectTeam: (projectId: string, teamId: string) => void;

  // Teams (Sales, Administration, …) — each team owns its projects
  teams: Team[];
  isTeamLead: boolean; // leads at least one team
  createTeam: (name: string, leadId?: string) => Promise<boolean>;
  updateTeam: (teamId: string, updates: { name?: string; leadId?: string }) => void;
  deleteTeam: (teamId: string) => Promise<boolean>;
  setTeamMember: (teamId: string, userId: string, member: boolean) => void;

  // Workload
  openPointsFor: (userId: string) => number; // story points of unfinished tasks
  updateWorkloadSettings: (s: { maxPointsPerPerson?: number; backlogAlertDays?: number }) => void;
  projectMembers: ProjectMember[];
  setProjectMember: (projectId: string, userId: string, member: boolean) => void;

  // Sprints
  sprints: Sprint[];
  activeSprint?: Sprint;
  createSprint: (name: string, goal: string, startDate: string, endDate: string) => Sprint;
  updateSprintStatus: (sprintId: string, status: 'planning' | 'active' | 'completed') => void;
  deleteSprint: (sprintId: string) => Promise<boolean>;
  updateSprintDates: (sprintId: string, startDate: string, endDate: string) => Promise<boolean>;

  // Tasks
  tasks: Task[];
  tenantTasks: Task[];
  projectTasks: Task[];
  createTask: (taskData: Omit<Task, 'id' | 'key' | 'createdAt' | 'updatedAt' | 'tenantId' | 'projectId'>) => Task;
  updateTask: (taskId: string, updates: Partial<Task>) => void;
  moveTaskStatus: (taskId: string, newStatus: TaskStatus) => void;
  deleteTask: (taskId: string) => void;
  canDeleteTask: (taskId: string) => boolean;
  addSubtask: (taskId: string, title: string) => void;
  toggleSubtask: (taskId: string, subtaskId: string) => void;
  addComment: (taskId: string, content: string) => void;

  // Meetings
  meetingNotes: MeetingNote[];
  tenantMeetingNotes: MeetingNote[];
  createMeetingNote: (noteData: Omit<MeetingNote, 'id' | 'createdAt' | 'tenantId' | 'projectId' | 'attendees' | 'organizerId'>) => MeetingNote;
  updateMeetingNote: (noteId: string, updates: Partial<MeetingNote>) => void;
  deleteMeetingNote: (noteId: string) => void;
  convertActionItemToTask: (meetingId: string, actionItem: ActionItem, targetSprintId?: string) => Task;

  // Filters
  filters: FilterState;
  setFilters: React.Dispatch<React.SetStateAction<FilterState>>;
  resetFilters: () => void;

  // Misc
  exportDatabaseJSON: () => void;
  importBackupJSON: (file: File) => Promise<void>;
  toastMessage: string | null;
  showToast: (msg: string) => void;
}

const WorkspaceContext = createContext<WorkspaceContextType | undefined>(undefined);

const EMPTY_TENANT: Tenant = {
  id: '', name: 'My Workboard', domain: '', slug: '', primaryColor: '#4f46e5', accentColor: '#06b6d4',
  slogan: '', industry: 'custom', tagline: '', ticketPrefix: 'MV', createdAt: '',
};
const NO_PROJECT: Project = {
  id: '', tenantId: '', key: '—', name: 'No project yet', description: '', leadId: '', color: '#64748b', status: 'planning',
};
const EMPTY_FILTERS: FilterState = { search: '', assigneeId: '', priority: '', tag: '', status: '' };
const ACTIVE_PROJECT_KEY = 'myworkboard_active_project';

const uuid = () => crypto.randomUUID();
const now = () => new Date().toISOString();

export const WorkspaceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [noAccess, setNoAccess] = useState(false);
  const [accessError, setAccessError] = useState<string | null>(null);

  const [tenant, setTenant] = useState<Tenant>(EMPTY_TENANT);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectMembers, setProjectMembers] = useState<ProjectMember[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [sprints, setSprints] = useState<Sprint[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [meetingNotes, setMeetingNotes] = useState<MeetingNote[]>([]);

  const [activeProjectId, setActiveProjectId] = useState<string>(() => {
    try { return localStorage.getItem(ACTIVE_PROJECT_KEY) || ''; } catch { return ''; }
  });
  const [activeView, setActiveView] = useState<ActiveView>('board');
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(prev => (prev === msg ? null : prev)), 3500);
  }, []);


  // A message saved just before a full page refresh (e.g. after importing a backup),
  // shown once the workspace has finished loading.
  useEffect(() => {
    if (loading) return;
    try {
      const msg = sessionStorage.getItem('mw-after-reload');
      if (msg) { sessionStorage.removeItem('mw-after-reload'); setTimeout(() => showToast(msg), 300); }
    } catch { /* storage not available */ }
  }, [loading, showToast]);

  // ---------- Loading ----------------------------------------------------
  const loadAll = useCallback(async (userId: string) => {
    let { data: me, error: meErr } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
    if (!meErr && !me) {
      // Invited after they already had a login? Create the profile from the invitation.
      const { data: claimed } = await supabase.rpc('claim_invitation');
      if (claimed) {
        ({ data: me, error: meErr } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle());
      }
    }
    if (meErr || !me) {
      setAccessError(meErr ? meErr.message : null);
      setNoAccess(true);
      setCurrentUser(null);
      return;
    }
    setNoAccess(false);
    setAccessError(null);
    const meUser = toUser(me);
    setCurrentUser(meUser);
    const admin = meUser.role === 'admin';

    const [t, team, p, pm, s, tk, mt, ma, tm, tmm, myTeamProfiles] = await Promise.all([
      supabase.from('tenants').select('*').eq('id', me.tenant_id).maybeSingle(),
      admin
        ? supabase.from('profiles').select('*').order('name')
        : supabase.from('team_directory').select('*').order('name'),
      supabase.from('projects').select('*').order('created_at'),
      supabase.from('project_members').select('*'),
      supabase.from('sprints').select('*').order('start_date'),
      supabase.from('tasks').select('*').order('created_at', { ascending: false }),
      supabase.from('meetings').select('*').order('starts_at', { ascending: false }),
      supabase.from('meeting_attendees').select('*'),
      supabase.from('teams').select('*').order('name'),
      supabase.from('team_members').select('*'),
      // A Team Lead may read the full details (email, phone) of their team members.
      admin ? Promise.resolve({ data: null, error: null }) : supabase.from('profiles').select('*'),
    ]);

    // Teams are optional (older databases may not have them yet), so their errors are ignored.
    const firstError = [t, team, p, pm, s, tk, mt, ma].find(r => r.error)?.error;
    if (firstError) showToast(`Could not load everything: ${firstError.message}`);

    if (t.data) setTenant(toTenant(t.data));
    const details = new Map<string, any>(((myTeamProfiles as any).data || []).map((r: any) => [r.id, r]));
    const teamUsers = (team.data || []).map((r: any) => toUser(details.get(r.id) || r));
    setUsers(teamUsers);
    const membersByTeam = new Map<string, string[]>();
    ((tmm as any).data || []).forEach((r: any) => {
      membersByTeam.set(r.team_id, [...(membersByTeam.get(r.team_id) || []), r.user_id]);
    });
    setTeams(((tm as any).data || []).map((r: any): Team => ({
      id: r.id, tenantId: r.tenant_id, name: r.name, leadId: r.lead_id || undefined,
      color: r.color || '#6366f1', memberIds: membersByTeam.get(r.id) || [],
    })));
    let projs = (p.data || []).map(toProject);
    // A brand-new organization has no projects yet: give the admin a "General" one to start with.
    if (admin && !p.error && projs.length === 0) {
      const general = {
        id: uuid(), tenant_id: me.tenant_id, key: 'GEN', name: 'General',
        description: 'Default project', lead_id: meUser.id, color: '#4f46e5', status: 'active',
      };
      const { error: genErr } = await supabase.from('projects').insert(general);
      if (!genErr) projs = [toProject(general)];
    }
    setProjects(projs);
    setProjectMembers((pm.data || []).map((r: any) => ({ projectId: r.project_id, userId: r.user_id })));
    setSprints((s.data || []).map(toSprint));
    setTasks((tk.data || []).map(toTask));

    const nameOf = (id: string) => teamUsers.find(u => u.id === id)?.name || 'Team member';
    const attendeesByMeeting = new Map<string, string[]>();
    (ma.data || []).forEach((r: any) => {
      attendeesByMeeting.set(r.meeting_id, [...(attendeesByMeeting.get(r.meeting_id) || []), r.user_id]);
    });
    setMeetingNotes((mt.data || []).map((r: any) => toMeeting(r, attendeesByMeeting.get(r.id) || [], nameOf)));

    setActiveProjectId(prev => (projs.some(x => x.id === prev) ? prev : projs[0]?.id || ''));
  }, [showToast]);

  const reload = useCallback(async () => {
    if (session?.user) await loadAll(session.user.id);
  }, [session, loadAll]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (!data.session) setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    const uid = session?.user?.id || null;
    if (!uid) {
      loadedFor.current = null;
      setCurrentUser(null);
      setNoAccess(false);
      setLoading(false);
      return;
    }
    if (loadedFor.current === uid) return;
    loadedFor.current = uid;
    setLoading(true);
    loadAll(uid).finally(() => setLoading(false));
  }, [session, loadAll]);

  // Live updates: when someone else changes tasks or meetings, refresh.
  useEffect(() => {
    if (!currentUser) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { loadAll(currentUser.id); }, 600);
    };
    const channel = supabase
      .channel('workboard-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'meetings' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_members' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'teams' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'team_members' }, refresh)
      .subscribe();
    return () => { clearTimeout(timer); supabase.removeChannel(channel); };
  }, [currentUser?.id, loadAll]);

  useEffect(() => {
    try { localStorage.setItem(ACTIVE_PROJECT_KEY, activeProjectId); } catch { /* storage unavailable */ }
  }, [activeProjectId]);

  // Branding colors
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--brand-primary', tenant.primaryColor);
    root.style.setProperty('--brand-accent', tenant.accentColor);
    root.style.setProperty('--brand-primary-light', `${tenant.primaryColor}dd`);
    root.style.setProperty('--brand-primary-dark', `${tenant.primaryColor}bb`);
  }, [tenant]);

  // ---------- Write helper ----------------------------------------------
  // Apply the change on screen immediately, save it, and reload if the database refuses.
  const save = useCallback(async (label: string, op: PromiseLike<{ error: { message: string } | null; data?: unknown }>, expectRows = false) => {
    const { error, data } = await op;
    const refused = !error && expectRows && Array.isArray(data) && data.length === 0;
    if (error || refused) {
      showToast(refused ? `${label}: you don't have permission to do this` : `${label} failed: ${error!.message}`);
      if (session?.user) loadAll(session.user.id);
      return false;
    }
    return true;
  }, [showToast, session, loadAll]);

  // ---------- Derived -----------------------------------------------------
  const isAdmin = currentUser?.role === 'admin';
  const isLead = currentUser?.role === 'lead';
  const activeProject = projects.find(p => p.id === activeProjectId) || projects[0] || NO_PROJECT;
  const hasProject = Boolean(activeProject.id);
  const projectTasks = useMemo(() => tasks.filter(t => t.projectId === activeProject.id), [tasks, activeProject.id]);
  const activeSprint = sprints.find(s => s.projectId === activeProject.id && s.status === 'active');
  const nameOf = (id: string) => users.find(u => u.id === id)?.name || 'Team member';

  // ---------- Organization ------------------------------------------------
  const updateTenantBrand = (updated: Partial<Tenant>) => {
    if (!isAdmin) { showToast('Only an admin can change branding'); return; }
    setTenant(prev => ({ ...prev, ...updated }));
    const row: Record<string, unknown> = {};
    if (updated.name !== undefined) row.name = updated.name;
    if (updated.primaryColor !== undefined) row.primary_color = updated.primaryColor;
    if (updated.accentColor !== undefined) row.accent_color = updated.accentColor;
    if (updated.tagline !== undefined) row.tagline = updated.tagline;
    if (updated.slogan !== undefined && updated.tagline === undefined) row.tagline = updated.slogan;
    if (updated.ticketPrefix !== undefined) row.ticket_prefix = updated.ticketPrefix;
    if (updated.logoUrl !== undefined) row.logo_url = updated.logoUrl || null;
    save('Saving branding', supabase.from('tenants').update(row).eq('id', tenant.id)).then(ok => ok && showToast('Branding saved'));
  };

  // ---------- People ------------------------------------------------------
  const inviteUser: WorkspaceContextType['inviteUser'] = async (data) => {
    const { data: res, error } = await supabase.functions.invoke('invite-user', {
      body: { ...data, redirectTo: window.location.origin },
    });
    if (error || res?.error) {
      let msg = res?.error || error?.message || 'unknown error';
      try {
        const body = await (error as any)?.context?.json?.();
        if (body?.error) msg = body.error;
      } catch { /* no JSON body */ }
      showToast(`Invite failed: ${msg}`);
      return false;
    }
    showToast(
      res?.linkedExisting ? `${data.name} already had a login and is now added`
      : res?.created ? `${data.name} added. Share the email and password with them privately.`
      : `Invitation email sent to ${data.email}`);
    if (session?.user) loadAll(session.user.id);
    return true;
  };

  const updateMyProfile: WorkspaceContextType['updateMyProfile'] = async (data) => {
    if (!currentUser) return false;
    const ok = await save('Saving profile', supabase.from('profiles')
      .update({ name: data.name, title: data.title, department: data.department, phone: data.phone || null })
      .eq('id', currentUser.id).select('id'), true);
    if (ok) {
      const merged = { ...currentUser, ...data, phone: data.phone || undefined };
      setCurrentUser(merged);
      setUsers(prev => prev.map(u => (u.id === currentUser.id ? { ...u, name: data.name, title: data.title, department: data.department } : u)));
    }
    return ok;
  };

  const updateUserRole = (userId: string, role: UserRole) => {
    setUsers(prev => prev.map(u => (u.id === userId ? { ...u, role } : u)));
    save('Changing role', supabase.from('profiles').update({ role }).eq('id', userId)).then(ok => ok && showToast(`Role updated to ${role}`));
  };

  const reassignAllTasks = (fromUserId: string, toUserId: string) => {
    setTasks(prev => prev.map(t => (t.assigneeId === fromUserId ? { ...t, assigneeId: toUserId } : t)));
    save('Reassigning tasks', supabase.from('tasks').update({ assignee_id: toUserId }).eq('assignee_id', fromUserId))
      .then(ok => ok && showToast(`Reassigned tasks to ${nameOf(toUserId)}`));
  };

  // Move only the chosen tasks to another person.
  const reassignTasks = async (taskIds: string[], toUserId: string) => {
    if (!taskIds.length) return false;
    const ok = await save('Reassigning tasks', supabase.from('tasks').update({ assignee_id: toUserId }).in('id', taskIds).select('id'), true);
    if (!ok) return false;
    setTasks(prev => prev.map(t => (taskIds.includes(t.id) ? { ...t, assigneeId: toUserId } : t)));
    showToast(`Moved ${taskIds.length} task${taskIds.length > 1 ? 's' : ''} to ${nameOf(toUserId)}`);
    return true;
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setSession(null);
    setTasks([]); setMeetingNotes([]); setUsers([]); setProjects([]); setSprints([]); setProjectMembers([]);
    setTenant(EMPTY_TENANT);
  };

  // ---------- Projects ----------------------------------------------------
  const createProject = async (name: string, description: string, clientName?: string, teamId?: string) => {
    if (!(isAdmin || isLead)) { showToast('Only an admin or team lead can create projects'); return null; }
    const key = name.split(' ').map(w => w[0]).join('').slice(0, 4).toUpperCase() || 'PRJ';
    const proj: Project = {
      id: uuid(), tenantId: tenant.id, key, name, description, clientName,
      leadId: currentUser?.id || '', color: tenant.primaryColor, status: 'active', teamId: teamId || undefined,
    };
    const ok = await save('Creating project', supabase.from('projects').insert({
      id: proj.id, tenant_id: proj.tenantId, key, name, description, client_name: clientName || null,
      lead_id: proj.leadId, color: proj.color, status: 'active', ...(teamId ? { team_id: teamId } : {}),
    }));
    if (!ok) return null;
    setProjects(prev => [...prev, proj]);
    setActiveProjectId(proj.id);
    showToast(`Created project "${name}"`);
    return proj;
  };

  const setProjectMember = (projectId: string, userId: string, member: boolean) => {
    if (member) {
      setProjectMembers(prev => [...prev, { projectId, userId }]);
      save('Adding to project', supabase.from('project_members').insert({ project_id: projectId, user_id: userId }));
    } else {
      setProjectMembers(prev => prev.filter(m => !(m.projectId === projectId && m.userId === userId)));
      save('Removing from project', supabase.from('project_members').delete().eq('project_id', projectId).eq('user_id', userId));
    }
  };

  const setProjectTeam = (projectId: string, teamId: string) => {
    setProjects(prev => prev.map(p => (p.id === projectId ? { ...p, teamId: teamId || undefined } : p)));
    save('Moving project to team', supabase.from('projects').update({ team_id: teamId || null }).eq('id', projectId).select('id'), true)
      .then(ok => ok && showToast(teamId ? `Project moved to ${teams.find(t => t.id === teamId)?.name || 'team'}` : 'Project is no longer in a team'));
  };

  // ---------- Teams -------------------------------------------------------
  const isTeamLead = teams.some(t => t.leadId === currentUser?.id);

  const createTeam = async (name: string, leadId?: string) => {
    if (!isAdmin) { showToast('Only an admin can create teams'); return false; }
    const team: Team = { id: uuid(), tenantId: tenant.id, name, leadId, color: tenant.primaryColor, memberIds: leadId ? [leadId] : [] };
    const ok = await save('Creating team', supabase.from('teams').insert({
      id: team.id, tenant_id: tenant.id, name, lead_id: leadId || null, color: team.color,
    }));
    if (!ok) return false;
    if (leadId) await save('Adding team lead', supabase.from('team_members').insert({ team_id: team.id, user_id: leadId }));
    setTeams(prev => [...prev, team].sort((a, b) => a.name.localeCompare(b.name)));
    showToast(`Created team "${name}"`);
    return true;
  };

  const updateTeam = (teamId: string, updates: { name?: string; leadId?: string }) => {
    const row: Record<string, unknown> = {};
    if (updates.name !== undefined) row.name = updates.name;
    if (updates.leadId !== undefined) row.lead_id = updates.leadId || null;
    setTeams(prev => prev.map(t => {
      if (t.id !== teamId) return t;
      const memberIds = updates.leadId && !t.memberIds.includes(updates.leadId) ? [...t.memberIds, updates.leadId] : t.memberIds;
      return { ...t, ...updates, leadId: updates.leadId !== undefined ? (updates.leadId || undefined) : t.leadId, memberIds };
    }));
    save('Saving team', supabase.from('teams').update(row).eq('id', teamId).select('id'), true).then(async ok => {
      if (ok && updates.leadId) {
        await supabase.from('team_members').upsert({ team_id: teamId, user_id: updates.leadId }, { onConflict: 'team_id,user_id', ignoreDuplicates: true });
      }
    });
  };

  const deleteTeam = async (teamId: string) => {
    const t = teams.find(x => x.id === teamId);
    const ok = await save('Deleting team', supabase.from('teams').delete().eq('id', teamId).select('id'), true);
    if (!ok) return false;
    setTeams(prev => prev.filter(x => x.id !== teamId));
    setProjects(prev => prev.map(p => (p.teamId === teamId ? { ...p, teamId: undefined } : p)));
    showToast(`Deleted team "${t?.name || ''}". Its projects and tasks are kept.`);
    return true;
  };

  const setTeamMember = (teamId: string, userId: string, member: boolean) => {
    setTeams(prev => prev.map(t => (t.id !== teamId ? t : {
      ...t, memberIds: member ? Array.from(new Set([...t.memberIds, userId])) : t.memberIds.filter(id => id !== userId),
    })));
    if (member) save('Adding to team', supabase.from('team_members').insert({ team_id: teamId, user_id: userId }));
    else save('Removing from team', supabase.from('team_members').delete().eq('team_id', teamId).eq('user_id', userId));
  };

  // ---------- Workload ----------------------------------------------------
  const openPointsFor = (userId: string) =>
    tasks.filter(t => t.assigneeId === userId && t.status !== 'done').reduce((sum, t) => sum + (t.storyPoints || 0), 0);

  const updateWorkloadSettings = (st: { maxPointsPerPerson?: number; backlogAlertDays?: number }) => {
    if (!isAdmin) return;
    setTenant(prev => ({ ...prev, ...st }));
    const row: Record<string, unknown> = {};
    if (st.maxPointsPerPerson !== undefined) row.max_points_per_person = st.maxPointsPerPerson;
    if (st.backlogAlertDays !== undefined) row.backlog_alert_days = st.backlogAlertDays;
    save('Saving settings', supabase.from('tenants').update(row).eq('id', tenant.id).select('id'), true)
      .then(ok => ok && showToast('Settings saved'));
  };

  // ---------- Sprints -----------------------------------------------------
  const createSprint = (name: string, goal: string, startDate: string, endDate: string): Sprint => {
    const sprint: Sprint = {
      id: uuid(), tenantId: tenant.id, projectId: activeProject.id, name, goal, startDate, endDate, status: 'planning',
    };
    setSprints(prev => [...prev, sprint]);
    save('Creating sprint', supabase.from('sprints').insert({
      id: sprint.id, tenant_id: sprint.tenantId, project_id: sprint.projectId, name, goal,
      start_date: startDate, end_date: endDate, status: 'planning',
    })).then(ok => ok && showToast(`Created sprint "${name}"`));
    return sprint;
  };

  // Deleting a sprint never deletes tasks: its tasks go back to the backlog
  // (the database clears their sprint automatically).
  const deleteSprint = async (sprintId: string) => {
    const sp = sprints.find(s => s.id === sprintId);
    const ok = await save('Deleting sprint', supabase.from('sprints').delete().eq('id', sprintId).select('id'), true);
    if (!ok) return false;
    setSprints(prev => prev.filter(s => s.id !== sprintId));
    setTasks(prev => prev.map(t => (t.sprintId === sprintId ? { ...t, sprintId: undefined } : t)));
    showToast(`Deleted sprint "${sp?.name || ''}"`);
    return true;
  };

  // Change a sprint's dates. Tasks in the sprint that were due after the new end date
  // now become due on the new end date.
  const updateSprintDates = async (sprintId: string, startDate: string, endDate: string) => {
    const ok = await save('Saving sprint dates',
      supabase.from('sprints').update({ start_date: startDate, end_date: endDate }).eq('id', sprintId).select('id'), true);
    if (!ok) return false;
    setSprints(prev => prev.map(s => (s.id === sprintId ? { ...s, startDate, endDate } : s)));
    const late = tasks.filter(t => t.sprintId === sprintId && t.status !== 'done' && (!t.dueDate || t.dueDate > endDate)).map(t => t.id);
    if (late.length) {
      setTasks(prev => prev.map(t => (late.includes(t.id) ? { ...t, dueDate: endDate } : t)));
      await save('Moving task due dates', supabase.from('tasks').update({ due_date: endDate }).in('id', late));
    }
    showToast(late.length ? `Sprint dates saved. ${late.length} task due date(s) moved to ${endDate}` : 'Sprint dates saved');
    return true;
  };

  const updateSprintStatus = (sprintId: string, status: 'planning' | 'active' | 'completed') => {
    // Only one active sprint per project: starting one completes the current one.
    const toComplete = status === 'active'
      ? sprints.filter(s => s.projectId === activeProject.id && s.id !== sprintId && s.status === 'active').map(s => s.id)
      : status === 'completed' ? [sprintId] : [];
    // Unfinished tasks of a completed sprint go back to the backlog.
    const backToBacklog = tasks.filter(t => t.sprintId && toComplete.includes(t.sprintId) && t.status !== 'done').map(t => t.id);
    setSprints(prev => prev.map(s => (s.id === sprintId ? { ...s, status } : toComplete.includes(s.id) ? { ...s, status: 'completed' } : s)));
    if (backToBacklog.length) {
      setTasks(prev => prev.map(t => (backToBacklog.includes(t.id) ? { ...t, sprintId: undefined } : t)));
      save('Moving unfinished tasks', supabase.from('tasks').update({ sprint_id: null }).in('id', backToBacklog));
    }
    const others = toComplete.filter(id => id !== sprintId);
    if (others.length) save('Updating sprints', supabase.from('sprints').update({ status: 'completed' }).in('id', others));
    const label = status === 'active' ? 'started' : status === 'completed' ? 'completed' : 'reopened';
    save('Updating sprint', supabase.from('sprints').update({ status }).eq('id', sprintId)).then(ok => ok && showToast(
      `Sprint ${label}` + (backToBacklog.length ? `; ${backToBacklog.length} unfinished task${backToBacklog.length > 1 ? 's' : ''} moved to the backlog` : '')));
  };

  // ---------- Tasks -------------------------------------------------------
  const nextKey = () => {
    const prefix = tenant.ticketPrefix || activeProject.key || 'TASK';
    const max = tasks.reduce((m, t) => {
      const n = parseInt(t.key.split('-').pop() || '0', 10);
      return isNaN(n) ? m : Math.max(m, n);
    }, 100);
    return `${prefix}-${max + 1}`;
  };

  const createTask: WorkspaceContextType['createTask'] = (taskData) => {
    const task: Task = {
      ...taskData,
      id: uuid(),
      key: nextKey(),
      tenantId: tenant.id,
      projectId: activeProject.id,
      reporterId: taskData.reporterId || currentUser?.id || '',
      createdAt: now(),
      updatedAt: now(),
    };
    if (!hasProject) {
      showToast(isAdmin || isLead
        ? 'Create a project first: Team & Access → New project.'
        : 'You are not in any project yet. Ask your admin to add you to one.');
      return task;
    }
    setTasks(prev => [task, ...prev]);
    save('Creating task', supabase.from('tasks').insert(fromTask(task)))
      .then(ok => ok && showToast(`Created ${task.key}: "${task.title.slice(0, 30)}"`));
    return task;
  };

  const updateTask = (taskId: string, updates: Partial<Task>) => {
    setTasks(prev => prev.map(t => (t.id === taskId ? { ...t, ...updates, updatedAt: now() } : t)));
    save('Saving task', supabase.from('tasks').update(fromTask(updates)).eq('id', taskId).select('id'), true);
  };

  const canDeleteTask = (taskId: string) => {
    if (isAdmin) return true;
    const t = tasks.find(x => x.id === taskId);
    const p = t && projects.find(x => x.id === t.projectId);
    return Boolean(isLead && p && p.leadId === currentUser?.id);
  };

  const moveTaskStatus = (taskId: string, newStatus: TaskStatus) => updateTask(taskId, { status: newStatus });

  const deleteTask = (taskId: string) => {
    if (!canDeleteTask(taskId)) { showToast('Only an admin or the project lead can delete tasks'); return; }
    setTasks(prev => prev.filter(t => t.id !== taskId));
    save('Deleting task', supabase.from('tasks').delete().eq('id', taskId).select('id'), true).then(ok => ok && showToast('Task deleted'));
  };

  const addSubtask = (taskId: string, title: string) => {
    const task = tasks.find(t => t.id === taskId);
    if (!task) return;
    updateTask(taskId, { subtasks: [...task.subtasks, { id: uuid(), title, completed: false }] });
  };

  const toggleSubtask = (taskId: string, subtaskId: string) => {
    const task = tasks.find(t => t.id === taskId);
    if (!task) return;
    updateTask(taskId, { subtasks: task.subtasks.map(st => (st.id === subtaskId ? { ...st, completed: !st.completed } : st)) });
  };

  const addComment = (taskId: string, content: string) => {
    const task = tasks.find(t => t.id === taskId);
    if (!task || !currentUser) return;
    updateTask(taskId, {
      comments: [...task.comments, {
        id: uuid(), userId: currentUser.id, userName: currentUser.name, userAvatar: currentUser.avatar, content, createdAt: now(),
      }],
    });
    showToast('Comment posted');
  };

  // ---------- Meetings ----------------------------------------------------
  const syncAttendees = async (meetingId: string, ids: string[]) => {
    await supabase.from('meeting_attendees').delete().eq('meeting_id', meetingId);
    if (ids.length) {
      await save('Saving attendees', supabase.from('meeting_attendees').insert(ids.map(user_id => ({ meeting_id: meetingId, user_id }))));
    }
  };

  const createMeetingNote: WorkspaceContextType['createMeetingNote'] = (noteData) => {
    const attendeeIds = Array.from(new Set(noteData.attendeeIds));
    const note: MeetingNote = {
      ...noteData,
      id: uuid(),
      tenantId: tenant.id,
      projectId: activeProject.id,
      organizerId: currentUser?.id,
      attendeeIds,
      attendees: [...attendeeIds.map(nameOf), ...noteData.guests],
      createdAt: now(),
    };
    setMeetingNotes(prev => [note, ...prev]);
    save('Saving meeting', supabase.from('meetings').insert(fromMeeting(note))).then(async ok => {
      if (!ok) return;
      await syncAttendees(note.id, attendeeIds.filter(id => id !== currentUser?.id));
      showToast(`Meeting scheduled: "${note.title}"`);
    });
    return note;
  };

  const updateMeetingNote = (noteId: string, updates: Partial<MeetingNote>) => {
    setMeetingNotes(prev => prev.map(m => {
      if (m.id !== noteId) return m;
      const merged = { ...m, ...updates };
      return { ...merged, attendees: [...merged.attendeeIds.map(nameOf), ...merged.guests] };
    }));
    save('Saving meeting', supabase.from('meetings').update(fromMeeting(updates)).eq('id', noteId).select('id'), true).then(async ok => {
      if (ok && updates.attendeeIds) await syncAttendees(noteId, updates.attendeeIds);
      if (ok) showToast('Meeting updated');
    });
  };

  const deleteMeetingNote = (noteId: string) => {
    setMeetingNotes(prev => prev.filter(m => m.id !== noteId));
    save('Deleting meeting', supabase.from('meetings').delete().eq('id', noteId).select('id'), true).then(ok => ok && showToast('Meeting deleted'));
  };

  const convertActionItemToTask = (meetingId: string, actionItem: ActionItem, targetSprintId?: string): Task => {
    const meeting = meetingNotes.find(m => m.id === meetingId);
    const assigneeId = actionItem.assigneeId || currentUser?.id || '';
    const task = createTask({
      title: actionItem.text,
      description: `Action item from meeting "${meeting?.title || 'Meeting'}" on ${meeting?.date?.replace('T', ' ') || 'today'}.`,
      status: 'todo',
      priority: 'high',
      assigneeId,
      reporterId: currentUser?.id || '',
      storyPoints: 3,
      sprintId: targetSprintId || activeSprint?.id,
      tags: ['Meeting-Action'],
      dueDate: actionItem.dueDate || new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0],
      subtasks: [],
      comments: [],
      clientRef: meeting?.clientName,
    });
    if (meeting) {
      updateMeetingNote(meetingId, {
        actionItems: meeting.actionItems.map(ai =>
          ai.id === actionItem.id ? { ...ai, status: 'converted_to_task', taskIdRef: task.id, taskKeyRef: task.key } : ai),
      });
    }
    return task;
  };

  // ---------- Export (admin backup) ----------------------------------------
  const exportDatabaseJSON = () => {
    const data = {
      app: 'My Workboard by MaVi', exportedAt: now(), organization: tenant,
      team: users, teams, projects, projectMembers, sprints, tasks, meetings: meetingNotes,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `myworkboard-backup-${tenant.slug || 'org'}-${now().split('T')[0]}.json`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('Backup downloaded');
  };

  // Restore from a backup file: adds back anything that is missing (e.g. deleted by
  // mistake). Items that still exist are left exactly as they are, nothing is deleted.
  // Only a backup of this same organization is accepted.
  const importBackupJSON = async (file: File) => {
    if (!isAdmin) { showToast('Only an admin can import a backup'); return; }
    let data: any;
    try { data = JSON.parse(await file.text()); } catch { showToast('This file is not a valid backup (.json)'); return; }
    if (!data || data.app !== 'My Workboard by MaVi' || !Array.isArray(data.tasks)) {
      showToast('This file is not a My Workboard backup'); return;
    }
    if (data.organization?.id && data.organization.id !== tenant.id) {
      showToast(`This backup belongs to "${data.organization.name || 'another organization'}", not ${tenant.name}`); return;
    }
    showToast('Importing backup…');
    const userIds = new Set(users.map(u => u.id));
    const person = (id?: string) => (id && userIds.has(id) ? id : null);
    const add = async (label: string, table: string, rows: Record<string, unknown>[], onConflict = 'id') => {
      if (!rows.length) return 0;
      const { data: added, error } = await supabase.from(table)
        .upsert(rows, { onConflict, ignoreDuplicates: true, defaultToNull: false }).select();
      if (error) throw new Error(`${label}: ${error.message}`);
      return added?.length || 0;
    };
    try {
      const backupTeams: Team[] = data.teams || [];
      await add('Teams', 'teams', backupTeams.map(t => ({
        id: t.id, tenant_id: tenant.id, name: t.name, lead_id: person(t.leadId), color: t.color || tenant.primaryColor,
      })));
      await add('Team members', 'team_members', backupTeams.flatMap(t => (t.memberIds || []).filter(id => userIds.has(id))
        .map(user_id => ({ team_id: t.id, user_id }))), 'team_id,user_id');
      const teamIds = new Set<string>([...teams.map(t => t.id), ...backupTeams.map(t => t.id)]);
      const projRows = (data.projects || []).map((p: Project) => ({
        id: p.id, tenant_id: tenant.id, key: p.key, name: p.name, description: p.description || '',
        client_name: p.clientName || null, lead_id: person(p.leadId), color: p.color, status: p.status,
        team_id: p.teamId && teamIds.has(p.teamId) ? p.teamId : null,
      }));
      const projectIds = new Set<string>([...projects.map(p => p.id), ...projRows.map((r: any) => r.id)]);
      const nProj = await add('Projects', 'projects', projRows);
      await add('Project members', 'project_members',
        (data.projectMembers || []).filter((m: ProjectMember) => projectIds.has(m.projectId) && userIds.has(m.userId))
          .map((m: ProjectMember) => ({ project_id: m.projectId, user_id: m.userId })), 'project_id,user_id');
      const sprintRows = (data.sprints || []).filter((s: Sprint) => projectIds.has(s.projectId)).map((s: Sprint) => ({
        id: s.id, tenant_id: tenant.id, project_id: s.projectId, name: s.name, goal: s.goal || '',
        start_date: s.startDate, end_date: s.endDate, status: s.status,
      }));
      const sprintIds = new Set<string>([...sprints.map(s => s.id), ...sprintRows.map((r: any) => r.id)]);
      const nSprints = await add('Sprints', 'sprints', sprintRows);
      const nTasks = await add('Tasks', 'tasks', (data.tasks as Task[]).filter(t => projectIds.has(t.projectId)).map(t => ({
        ...fromTask({ ...t, tenantId: tenant.id }),
        assignee_id: person(t.assigneeId), reporter_id: person(t.reporterId),
        sprint_id: t.sprintId && sprintIds.has(t.sprintId) ? t.sprintId : null,
        team_id: t.teamId && teamIds.has(t.teamId) ? t.teamId : null,
        created_at: t.createdAt, updated_at: t.updatedAt,
      })));
      const meetings: MeetingNote[] = data.meetings || [];
      const meetRows = meetings.map(m => ({
        ...fromMeeting({ ...m, tenantId: tenant.id }),
        project_id: m.projectId && projectIds.has(m.projectId) ? m.projectId : null,
        organizer_id: person(m.organizerId), created_at: m.createdAt,
      }));
      const nMeet = await add('Meetings', 'meetings', meetRows);
      await add('Meeting attendees', 'meeting_attendees',
        meetings.flatMap(m => (m.attendeeIds || []).filter(id => userIds.has(id)).map(user_id => ({ meeting_id: m.id, user_id }))),
        'meeting_id,user_id');
      const total = nProj + nSprints + nTasks + nMeet;
      const msg = total
        ? `Restored ${nTasks} task(s), ${nMeet} meeting(s), ${nSprints} sprint(s), ${nProj} project(s)`
        : 'Nothing to restore: everything in this backup is already here';
      // Refresh the whole page and open the home page (Kanban board), then show the result.
      try { sessionStorage.setItem('mw-after-reload', msg); } catch { /* ignore */ }
      showToast(`${msg}. Refreshing…`);
      setTimeout(() => window.location.assign('/'), 1200);
    } catch (e: any) {
      // Still refresh and go to the board, so anything already restored shows up.
      const msg = `Import stopped. ${e?.message || 'Unknown error'}`;
      try { sessionStorage.setItem('mw-after-reload', msg); } catch { /* ignore */ }
      showToast(`${msg}. Refreshing…`);
      setTimeout(() => window.location.assign('/'), 2500);
    }
  };

  return (
    <WorkspaceContext.Provider
      value={{
        session, loading, noAccess, accessError, signOut, reload,
        activeTenant: tenant, updateTenantBrand,
        currentUser, isAdmin, isLead, isViewer: currentUser?.role === 'user', tenantUsers: users, inviteUser, updateUserRole, updateMyProfile, reassignAllTasks, reassignTasks,
        logout: () => { signOut(); },
        activeView, setActiveView,
        activeProject, hasProject, setActiveProject: p => setActiveProjectId(p.id), tenantProjects: projects, createProject,
        projectMembers, setProjectMember, setProjectTeam,
        teams, isTeamLead, createTeam, updateTeam, deleteTeam, setTeamMember,
        openPointsFor, updateWorkloadSettings,
        sprints, activeSprint, createSprint, updateSprintStatus, deleteSprint, updateSprintDates,
        tasks, tenantTasks: tasks, projectTasks,
        createTask, updateTask, moveTaskStatus, deleteTask, canDeleteTask, addSubtask, toggleSubtask, addComment,
        meetingNotes, tenantMeetingNotes: meetingNotes,
        createMeetingNote, updateMeetingNote, deleteMeetingNote, convertActionItemToTask,
        filters, setFilters, resetFilters: () => setFilters(EMPTY_FILTERS),
        exportDatabaseJSON, importBackupJSON, toastMessage, showToast,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
};

export const useWorkspace = () => {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error('useWorkspace must be used within a WorkspaceProvider');
  return context;
};
