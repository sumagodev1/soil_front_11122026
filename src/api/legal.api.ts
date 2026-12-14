import { api } from './client';
import type { Lang, LangText } from './notifications.api';

/**
 * Legal pages of the three apps (Farmer App API C21b): Terms & Conditions, Privacy Policy and About.
 * One set for all apps; English is required, Marathi / Hindi fall back to English when empty. FAQs are
 * edited in Knowledge → FAQs, not here. Reads need settings:view, the edit needs settings:edit.
 */
export type LegalPageType = 'terms' | 'privacy' | 'about';
export const LEGAL_PAGE_LABEL: Record<LegalPageType, string> = {
  terms: 'Terms & Conditions',
  privacy: 'Privacy Policy',
  about: 'About',
};
export type LegalText = { en: string } & LangText;

export interface LegalPageSummary {
  type: LegalPageType;
  title: LegalText;
  /** IST date shown as the page version (YYYY-MM-DD). */
  version: string;
  updatedAt: string;
  updatedBy: { id: string; name: string } | null;
}
export interface LegalPage {
  type: LegalPageType;
  title: LegalText;
  contentHtml: LegalText;
  version: string;
  updatedAt: string;
}
export interface LegalPageInput {
  title: LegalText;
  contentHtml: LegalText;
  /** YYYY-MM-DD; the server uses today (IST) when omitted. */
  version?: string;
  reason?: string;
}

export const LEGAL_LANGS: Lang[] = ['en', 'mr', 'hi'];
/** Mirrors the server check (422 "Scripts and embedded content are not allowed"). */
export const UNSAFE_HTML = /<script|<iframe|<object|<embed|javascript:|\son\w+\s*=/i;
export const LEGAL_LIMITS = { titleMin: 2, title: 150, content: 15_000, reason: 250 } as const;

const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);

export const legalPagesApi = {
  list: () => one(api.get<LegalPageSummary[]>('/legal-pages')),
  get: (type: LegalPageType) => one(api.get<LegalPage>(`/legal-pages/${type}`)),
  update: (type: LegalPageType, input: LegalPageInput) => one(api.put<LegalPage>(`/legal-pages/${type}`, input)),
};
