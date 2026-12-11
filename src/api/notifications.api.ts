import { api } from './client';

const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);
type Query = Record<string, string | number>;

// ── Uploads (presign → PUT → fileKey) ────────────────────────────────────────
export interface UploadTicket {
  fileKey: string;
  uploadUrl: string;
  method: 'PUT';
  expiresInSec: number;
}

/** Uploads one file for a purpose and returns its fileKey, to send in the business API. */
export async function uploadFile(purpose: string, file: File): Promise<string> {
  const mimeType = file.type || 'application/octet-stream';
  const t = await one(api.post<UploadTicket>('/uploads/presign', { purpose, fileName: file.name, mimeType, sizeBytes: file.size }));
  const res = await fetch(t.uploadUrl, { method: 'PUT', headers: { 'Content-Type': mimeType }, body: file });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new Error(body?.error?.message ?? `Upload failed (${res.status})`);
  }
  return t.fileKey;
}

export const filesApi = {
  /** A short-lived link to show a file (e.g. a photo) inline. */
  url: (fileKey: string) => one(api.get<{ url: string }>('/files/url', { params: { fileKey } })).then((r) => r.url),
  /** Opens a file in a new tab through a short-lived link. */
  async open(fileKey: string) {
    const link = await one(api.get<{ url: string }>('/files/url', { params: { fileKey } }));
    window.open(link.url, '_blank', 'noopener');
  },
};

// ── Admin messages ───────────────────────────────────────────────────────────
/** ADMIN = the Admin Panel's own in-app inbox (automatic notifications to admin users only, never a campaign). */
export type NotificationApp = 'FARMER' | 'DISTRIBUTOR' | 'OFFICER' | 'ADMIN';
/** Apps an admin message (campaign) can be sent to; the server answers 422 body.app for ADMIN. */
export type CampaignApp = Exclude<NotificationApp, 'ADMIN'>;
export const CAMPAIGN_APPS: CampaignApp[] = ['FARMER', 'DISTRIBUTOR', 'OFFICER'];
export type CampaignStatus = 'SCHEDULED' | 'SENT' | 'CANCELLED' | 'FAILED';
/**
 * FILTERED: farmers by locationIds AND cropIds (an ACTIVE live plantation of one of the crops; step 16);
 * distributors by tierIds AND locationIds. cropIds is FARMER-only (422 body.audience.cropIds otherwise); omitted = [].
 */
export type Audience =
  | { mode: 'ALL' }
  | { mode: 'FILTERED'; locationIds: string[]; tierIds: string[]; cropIds?: string[] }
  | { mode: 'SELECTED'; profileIds: string[] };

export const APP_LABEL: Record<NotificationApp, string> = {
  FARMER: 'Farmers',
  DISTRIBUTOR: 'Distributors',
  OFFICER: 'Officers',
  ADMIN: 'Admin Panel',
};

/** Title / message lengths per app (Admin Panel §10.2). */
export const LIMITS: Record<NotificationApp, { title: [number, number]; message: [number, number] }> = {
  FARMER: { title: [5, 100], message: [10, 1000] },
  DISTRIBUTOR: { title: [5, 80], message: [10, 500] },
  OFFICER: { title: [5, 100], message: [10, 1000] },
  ADMIN: { title: [5, 100], message: [10, 1000] },
};

/** App screens a distributor message may open. */
export const LINK_SCREENS = [
  { value: 'EDU_CONTENT', label: 'Educational content' },
  { value: 'MEETING_DETAILS', label: 'Meetings' },
  { value: 'PROFILE_STATUS', label: 'Profile status' },
  { value: 'TERRITORY', label: 'Territory' },
  { value: 'MY_NETWORK', label: 'My network' },
];

export interface Campaign {
  id: string;
  app: CampaignApp;
  audience: Audience;
  title: string;
  message: string;
  deepLink: { screen: string; params?: Record<string, string> } | null;
  imageKey: string | null;
  status: CampaignStatus;
  scheduleAt: string | null;
  sentAt: string | null;
  recipientCount: number;
  readCount: number;
  cancelReason: string | null;
  createdAt: string;
}
export interface CampaignDetail extends Campaign {
  attachments: { fileKey: string; name: string; mimeType: string; sizeBytes: number }[];
  recipients: { userId: string; name: string; phone: string | null; readAt: string | null }[];
}
export interface AudienceCount {
  matched: number;
  reachable: number;
  withoutLogin: number;
}
export interface SendInput {
  app: CampaignApp;
  audience: Audience;
  title: string;
  message: string;
  attachments?: string[];
  imageKey?: string | null;
  link?: { screen: string } | null;
  scheduleAt?: string | null;
}

export const notificationsApi = {
  list: (query: Query, signal?: AbortSignal) => api.get<Campaign[]>('/notifications', { params: query, signal }),
  get: (id: string) => one(api.get<CampaignDetail>(`/notifications/${id}`)),
  preview: (app: CampaignApp, audience: Audience) => one(api.post<AudienceCount>('/notifications/preview', { app, audience })),
  send: (input: SendInput) => one(api.post<CampaignDetail>('/notifications', input, { timeout: 300_000 })),
  cancel: (id: string, reason: string) => one(api.post<CampaignDetail>(`/notifications/${id}/cancel`, { reason })),
};

// ── Templates ────────────────────────────────────────────────────────────────
export type Lang = 'en' | 'mr' | 'hi';
export const LANG_LABEL: Record<Lang, string> = { en: 'English', mr: 'मराठी', hi: 'हिन्दी' };
export type LangText = Partial<Record<Lang, string>>;
export interface NotificationTemplate {
  code: string;
  app: NotificationApp;
  name: string;
  description: string;
  placeholders: string[];
  title: LangText;
  message: LangText;
  isActive: boolean;
  defaults: { title: string; message: string };
  updatedAt: string | null;
}

export const templatesApi = {
  list: () => one(api.get<NotificationTemplate[]>('/notification-templates')),
  update: (code: string, input: { title?: LangText; message?: LangText; isActive?: boolean }) =>
    one(api.put<NotificationTemplate>(`/notification-templates/${code}`, input)),
};
