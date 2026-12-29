import { Tenant, User, Project, Sprint, Task, MeetingNote } from '../types';

// Database rows use snake_case; the app uses camelCase. These helpers convert both ways.

const avatarFor = (name: string) =>
  `https://ui-avatars.com/api/?background=4f46e5&color=fff&name=${encodeURIComponent(name || 'U')}`;

export const toTenant = (r: any): Tenant => ({
  id: r.id,
  name: r.name,
  domain: r.domain,
  slug: (r.domain || '').split('.')[0],
  logoUrl: r.logo_url || undefined,
  logoPreset: r.logo_url ? 'custom' : 'tech',
  primaryColor: r.primary_color,
  accentColor: r.accent_color,
  slogan: r.tagline || '',
  industry: 'custom',
  tagline: r.tagline || '',
  ticketPrefix: r.ticket_prefix || 'MV',
  createdAt: r.created_at,
  maxPointsPerPerson: r.max_points_per_person ?? 5,
  backlogAlertDays: r.backlog_alert_days ?? 7,
});

export const toUser = (r: any): User => ({
  id: r.id,
  tenantId: r.tenant_id || '',
  name: r.name,
  email: r.email || '',
  avatar: r.avatar_url || avatarFor(r.name),
  role: r.role,
  department: r.department || '',
  title: r.title || '',
  hourlyCapacity: r.weekly_hours ?? 40,
  phone: r.phone || undefined,
  status: 'active',
  joinedAt: r.created_at ? String(r.created_at).slice(0, 10) : undefined,
});

export const toProject = (r: any): Project => ({
  id: r.id,
  tenantId: r.tenant_id,
  key: r.key,
  name: r.name,
  description: r.description || '',
  clientName: r.client_name || undefined,
  leadId: r.lead_id || '',
  color: r.color,
  status: r.status,
  teamId: r.team_id || undefined,
});

export const toSprint = (r: any): Sprint => ({
  id: r.id,
  tenantId: r.tenant_id,
  projectId: r.project_id,
  name: r.name,
  goal: r.goal || '',
  startDate: r.start_date,
  endDate: r.end_date,
  status: r.status,
});

export const toTask = (r: any): Task => ({
  id: r.id,
  key: r.key,
  tenantId: r.tenant_id,
  projectId: r.project_id,
  title: r.title,
  description: r.description || '',
  status: r.status,
  priority: r.priority,
  assigneeId: r.assignee_id || '',
  reporterId: r.reporter_id || '',
  storyPoints: r.story_points ?? 0,
  sprintId: r.sprint_id || undefined,
  tags: r.tags || [],
  dueDate: r.due_date || '',
  subtasks: r.subtasks || [],
  comments: r.comments || [],
  teamId: r.team_id || undefined,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export const fromTask = (t: Partial<Task>) => {
  const row: Record<string, unknown> = {};
  if (t.id !== undefined) row.id = t.id;
  if (t.key !== undefined) row.key = t.key;
  if (t.tenantId !== undefined) row.tenant_id = t.tenantId;
  if (t.projectId !== undefined) row.project_id = t.projectId;
  if (t.title !== undefined) row.title = t.title;
  if (t.description !== undefined) row.description = t.description;
  if (t.status !== undefined) row.status = t.status;
  if (t.priority !== undefined) row.priority = t.priority;
  if (t.assigneeId !== undefined) row.assignee_id = t.assigneeId || null;
  if (t.reporterId !== undefined) row.reporter_id = t.reporterId || null;
  if (t.storyPoints !== undefined) row.story_points = t.storyPoints;
  if (t.sprintId !== undefined) row.sprint_id = t.sprintId || null;
  if (t.tags !== undefined) row.tags = t.tags;
  if (t.dueDate !== undefined) row.due_date = t.dueDate || null;
  if (t.subtasks !== undefined) row.subtasks = t.subtasks;
  if (t.comments !== undefined) row.comments = t.comments;
  if (t.teamId !== undefined) row.team_id = t.teamId || null;
  return row;
};

// 'YYYY-MM-DDTHH:mm' in the viewer's local time <-> ISO timestamp
export const isoToLocalInput = (iso: string) => {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const localInputToIso = (local: string) => new Date(local).toISOString();

export const formatMeetingDate = (local: string) => {
  const d = new Date(local);
  if (isNaN(d.getTime())) return local;
  return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
};

export const toMeeting = (r: any, attendeeIds: string[], nameOf: (id: string) => string): MeetingNote => {
  const guests: string[] = r.guests || [];
  return {
    id: r.id,
    tenantId: r.tenant_id,
    projectId: r.project_id || '',
    title: r.title,
    clientName: r.client_name || '',
    clientContact: r.client_contact || undefined,
    date: isoToLocalInput(r.starts_at),
    durationMinutes: r.duration_minutes,
    meetingType: r.meeting_type,
    organizerId: r.organizer_id || undefined,
    attendeeIds,
    guests,
    attendees: [...attendeeIds.map(nameOf), ...guests],
    location: r.location || '',
    agenda: r.agenda || '',
    discussion: r.discussion || '',
    decisions: r.decisions || [],
    actionItems: r.action_items || [],
    tags: r.tags || [],
    createdAt: r.created_at,
  };
};

export const fromMeeting = (m: Partial<MeetingNote>) => {
  const row: Record<string, unknown> = {};
  if (m.id !== undefined) row.id = m.id;
  if (m.tenantId !== undefined) row.tenant_id = m.tenantId;
  if (m.projectId !== undefined) row.project_id = m.projectId || null;
  if (m.organizerId !== undefined) row.organizer_id = m.organizerId;
  if (m.title !== undefined) row.title = m.title;
  if (m.clientName !== undefined) row.client_name = m.clientName;
  if (m.clientContact !== undefined) row.client_contact = m.clientContact || null;
  if (m.date !== undefined) row.starts_at = localInputToIso(m.date);
  if (m.durationMinutes !== undefined) row.duration_minutes = m.durationMinutes;
  if (m.meetingType !== undefined) row.meeting_type = m.meetingType;
  if (m.location !== undefined) row.location = m.location;
  if (m.guests !== undefined) row.guests = m.guests;
  if (m.agenda !== undefined) row.agenda = m.agenda;
  if (m.discussion !== undefined) row.discussion = m.discussion;
  if (m.decisions !== undefined) row.decisions = m.decisions;
  if (m.actionItems !== undefined) row.action_items = m.actionItems;
  if (m.tags !== undefined) row.tags = m.tags;
  return row;
};
