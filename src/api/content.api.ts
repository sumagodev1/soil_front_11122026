import { api, http } from './client';
import type { Audience } from './notifications.api';
import type { AreaRef } from './profiles.api';

/** Content sections (Admin Panel §7.1–7.4): one API, the kind slug picks the RBAC module. */
export type ContentSlug =
  | 'farmer-videos'
  | 'farmer-articles'
  | 'distributor-videos'
  | 'distributor-articles'
  | 'knowledge-videos'
  | 'knowledge-articles'
  | 'faqs'
  | 'technology'
  | 'crop-guidance'
  | 'banners';
export type ContentStatus = 'DRAFT' | 'IN_REVIEW' | 'PUBLISHED' | 'ARCHIVED';
export type Lang3 = { en?: string; mr?: string; hi?: string };
export type WorkflowAction = 'submit_review' | 'return_draft' | 'publish' | 'archive' | 'unpublish' | 'restore';

export interface KindConfig {
  slug: ContentSlug;
  module: string;
  label: string;
  /** Educational content: whose progress is tracked. */
  app: 'FARMER' | 'DISTRIBUTOR' | null;
  media: 'VIDEO' | 'ARTICLE' | null;
}
export const KIND_CONFIG: Record<ContentSlug, KindConfig> = {
  'farmer-videos': { slug: 'farmer-videos', module: 'edu_farmer', label: 'video', app: 'FARMER', media: 'VIDEO' },
  'farmer-articles': { slug: 'farmer-articles', module: 'edu_farmer', label: 'article', app: 'FARMER', media: 'ARTICLE' },
  'distributor-videos': { slug: 'distributor-videos', module: 'edu_distributor', label: 'video', app: 'DISTRIBUTOR', media: 'VIDEO' },
  'distributor-articles': {
    slug: 'distributor-articles',
    module: 'edu_distributor',
    label: 'article',
    app: 'DISTRIBUTOR',
    media: 'ARTICLE',
  },
  'knowledge-videos': { slug: 'knowledge-videos', module: 'knowledge', label: 'video', app: null, media: 'VIDEO' },
  'knowledge-articles': { slug: 'knowledge-articles', module: 'knowledge', label: 'article', app: null, media: 'ARTICLE' },
  faqs: { slug: 'faqs', module: 'knowledge', label: 'FAQ', app: null, media: null },
  technology: { slug: 'technology', module: 'technology', label: 'card', app: null, media: null },
  'crop-guidance': { slug: 'crop-guidance', module: 'crop_guidance', label: 'guidance', app: null, media: null },
  banners: { slug: 'banners', module: 'banners', label: 'banner', app: null, media: null },
};

export const TECH_SECTIONS = [
  { value: 'OVERVIEW', label: 'Overview', limit: 1 },
  { value: 'PILLAR', label: 'Pillar', limit: 4 },
  { value: 'PRINCIPLE', label: 'Principle', limit: 3 },
];
export const BANNER_SCREENS: { value: string; label: string; params: string[] }[] = [
  { value: 'NONE', label: 'Nothing (image only)', params: [] },
  { value: 'HOME', label: 'Home', params: [] },
  { value: 'EDU_CONTENT', label: 'Educational content', params: ['tab'] },
  { value: 'KNOWLEDGE', label: 'Knowledge Centre', params: [] },
  { value: 'KNOWLEDGE_VIDEO', label: 'A knowledge video', params: ['contentId'] },
  { value: 'KNOWLEDGE_ARTICLE', label: 'A knowledge article', params: ['contentId'] },
  { value: 'TECHNOLOGY', label: 'SCT Technology', params: [] },
  { value: 'PRODUCTS', label: 'Products', params: [] },
  { value: 'PRODUCT_DETAILS', label: 'A product', params: ['productId'] },
  { value: 'CROP_GUIDANCE', label: 'Crop guidance of a crop', params: ['cropId'] },
  { value: 'MY_SCHEDULE', label: 'My Schedule', params: [] },
  { value: 'MEETINGS', label: 'Meetings', params: [] },
  { value: 'FARM_VISIT', label: 'Farm visit', params: [] },
  { value: 'SUPPORT', label: 'Support', params: [] },
  { value: 'CALCULATOR', label: 'Calculator', params: [] },
];

export interface ContentItem {
  id: string;
  kind: string;
  kindSlug: ContentSlug;
  status: ContentStatus;
  title: Lang3;
  body: Lang3;
  videoKey: string | null;
  durationSec: number | null;
  thumbnailKey: string | null;
  imageKeys: Lang3;
  sequence: number;
  isMandatory: boolean;
  minReadSeconds: number | null;
  readMinutes: number | null;
  language: 'en' | 'mr' | 'hi' | null;
  audience: Audience | null;
  dueDate: string | null;
  tags: string[];
  cropIds: string[];
  productIds: string[];
  relatedIds: string[];
  isPinned: boolean;
  section: string | null;
  cropId: string | null;
  categoryId: string | null;
  stageId: string | null;
  linkScreen: string | null;
  linkParams: Record<string, string> | null;
  startDate: string | null;
  endDate: string | null;
  isLive: boolean;
  liveVersion: number | null;
  requiredVersion: number | null;
  hasChanges: boolean;
  reviewNote: string | null;
  bannerState: 'SCHEDULED' | 'RUNNING' | 'ENDED' | null;
  isOverdue: boolean;
  wordCount: number;
  effectiveMinReadSeconds: number | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface ContentDetail extends ContentItem {
  createdBy: string | null;
  updatedBy: string | null;
  versions: { version: number; requireRedo: boolean; publishedAt: string; publishedBy: string | null }[];
  audienceCount: { matched: number; reachable: number } | null;
  /** removed: the distributor was deleted after being chosen (take it out before saving). */
  audienceLabels: { locations: AreaRef[]; profiles: { id: string; label: string; removed?: boolean }[] } | null;
}
export type ProgressStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'SUMMARY_NOTE_PENDING' | 'COMPLETED';
export interface ProgressRow {
  userId: string;
  profileId: string;
  code: string;
  name: string;
  mobile: string;
  status: ProgressStatus;
  isOverdue: boolean;
  watchedPercent: number;
  lastPositionSec: number;
  sessions: number;
  skips: number;
  openedCount: number;
  firstOpenedAt: string | null;
  maxScrollPercent: number;
  timeSpentSec: number;
  summaryNote: string | null;
  completedAt: string | null;
}
export interface ProgressSummary {
  total: number;
  notStarted: number;
  inProgress: number;
  summaryNotePending: number;
  completed: number;
  overdue: number;
}
export type ContentInput = Record<string, unknown>;
type Meta = { page: number; limit: number; total: number; totalPages: number; hasNext: boolean; hasPrev: boolean };

const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);

/** One farmer's / distributor's status on every live educational item they must complete. */
export type ProfileEducation = {
  hasLogin: boolean;
  items: {
    contentId: string;
    kind: ContentItem['kind'];
    kindSlug: ContentSlug;
    title: Lang3;
    dueDate: string | null;
    status: ProgressStatus;
    isOverdue: boolean;
    watchedPercent: number;
    openedCount: number;
    completedAt: string | null;
    summaryNote: string | null;
  }[];
};

export const contentApi = {
  list: (slug: ContentSlug, query: Record<string, string | number | undefined>, signal?: AbortSignal) =>
    api.get<ContentItem[]>(`/content/${slug}`, { params: query, signal }),
  get: (slug: ContentSlug, id: string) => one(api.get<ContentDetail>(`/content/${slug}/${id}`)),
  create: (slug: ContentSlug, input: ContentInput) => one(api.post<ContentDetail>(`/content/${slug}`, input)),
  update: (slug: ContentSlug, id: string, input: ContentInput) => one(api.put<ContentDetail>(`/content/${slug}/${id}`, input)),
  workflow: (
    slug: ContentSlug,
    id: string,
    body: { action: WorkflowAction; requireRedo?: boolean; note?: string; expectedUpdatedAt?: string },
  ) => one(api.post<ContentDetail>(`/content/${slug}/${id}/workflow`, body)),
  reorder: (slug: ContentSlug, ids: string[]) => one(api.put<{ ids: string[] }>(`/content/${slug}/sequence`, { ids })),
  move: (slug: ContentSlug, id: string, direction: 'up' | 'down') =>
    one(api.post<{ ids: string[] }>(`/content/${slug}/${id}/move`, { direction })),
  version: (slug: ContentSlug, id: string, version: number) =>
    one(
      api.get<{ contentId: string; version: number; snapshot: Partial<ContentItem>; requireRedo: boolean; publishedAt: string }>(
        `/content/${slug}/${id}/versions/${version}`,
      ),
    ),
  forProfile: (app: 'farmer' | 'distributor', profileId: string) =>
    one(api.get<ProfileEducation>(`/content/education/${app}/${profileId}`)),
  progress: (slug: ContentSlug, id: string, query: Record<string, string | number | undefined>) =>
    api
      .get<{ published: boolean; requiredVersion: number | null; summary: ProgressSummary; items: ProgressRow[] }>(
        `/content/${slug}/${id}/progress`,
        {
          params: query,
        },
      )
      .then((r) => ({ ...r.data, meta: r.meta as Meta })),
  async exportProgress(slug: ContentSlug, id: string) {
    const res = await http.get<Blob>(`/content/${slug}/${id}/progress`, { params: { format: 'csv' }, responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = Object.assign(document.createElement('a'), { href: url, download: `progress-${slug}.csv` });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  },
};

export const STATUS_LABEL: Record<ContentStatus, string> = {
  DRAFT: 'Draft',
  IN_REVIEW: 'In review',
  PUBLISHED: 'Published',
  ARCHIVED: 'Archived',
};
export const PROGRESS_LABEL: Record<ProgressStatus, string> = {
  NOT_STARTED: 'Not started',
  IN_PROGRESS: 'In progress',
  SUMMARY_NOTE_PENDING: 'Summary note pending',
  COMPLETED: 'Completed',
};
export const duration = (s: number | null) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '—');
