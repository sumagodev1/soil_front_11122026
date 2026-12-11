import { api, http } from './client';

const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);
type Query = Record<string, string | number>;

export interface AuditActor {
  id: string;
  email: string;
  username?: string;
  firstName: string;
  lastName: string | null;
  name: string;
}

export interface AuditEntry {
  id: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  oldValues: Record<string, unknown> | null;
  newValues: Record<string, unknown> | null;
  ipAddress: string | null;
  userAgent: string | null;
  requestId: string | null;
  createdAt: string;
  actorId: string | null;
  actor: AuditActor | null;
}

export interface LoginAttempt {
  id: string;
  email: string;
  success: boolean;
  failureReason: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  user: { id: string; email: string; firstName: string; lastName: string | null } | null;
}

export const auditApi = {
  list: (query: Query, signal?: AbortSignal) => api.get<AuditEntry[]>('/audit-logs', { params: query, signal }),
  get: (id: string) => one(api.get<AuditEntry>(`/audit-logs/${id}`)),
  meta: () => one(api.get<{ actions: string[]; entityTypes: string[] }>('/audit-logs/meta')),
  loginAttempts: (query: Query, signal?: AbortSignal) => api.get<LoginAttempt[]>('/audit-logs/login-attempts', { params: query, signal }),

  /**
   * Downloads the CSV export with the current filters. Goes through the authenticated client
   * (Bearer token + automatic refresh), then hands the file to the browser.
   */
  async exportCsv(query: Query): Promise<void> {
    const res = await http.get<Blob>('/audit-logs/export', { params: query, responseType: 'blob', timeout: 120_000 });
    const disposition = String(res.headers['content-disposition'] ?? '');
    const name = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? 'audit-logs.csv';
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  },
};

// ---------------------------------------------------------------- dashboard
export interface DashboardStats {
  users: { total: number; active: number; inactive: number; locked: number; deleted: number; newToday: number };
  roles: { total: number; active: number; inactive: number };
  permissions: { total: number; active: number; inactive: number };
  modules: { total: number };
  menus: { total: number };
  sessions: { active: number };
  logins: { today: { successful: number; failed: number } };
  timeZone: string;
  generatedAt: string;
}

export interface LoginActivityDay {
  date: string;
  successful: number;
  failed: number;
  uniqueUsers: number;
}

export type RecentActivity = Pick<AuditEntry, 'id' | 'action' | 'entityType' | 'entityId' | 'ipAddress' | 'createdAt'> & {
  actor: AuditActor | null;
};

/** The browser's IANA time zone, so "today" and chart days match the user's clock. */
export const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

export const dashboardApi = {
  stats: () => one(api.get<DashboardStats>('/dashboard/stats', { params: { tz: browserTimeZone() } })),
  loginActivity: (days: number) => one(api.get<LoginActivityDay[]>('/dashboard/login-activity', { params: { days, tz: browserTimeZone() } })),
  recentActivity: (limit = 8) => one(api.get<RecentActivity[]>('/dashboard/recent-activity', { params: { limit } })),
};
