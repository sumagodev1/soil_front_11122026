import { api } from './client';
import type { ExportFormat, NamedRef } from './tasks.api';

/**
 * Reports & Downloads (build step 20): Admin Panel §10.3, DA31 (Distributor reports), A17 (Officer reports) and the
 * Farmer reports of §10.3, on ONE report engine. Report types, their filters and columns come from the server
 * (`types`), so the UI renders any report generically.
 *
 * RBAC modules (actions list / export):
 *  - `reports_farmer`      "Farmer Reports"       list = view reports on screen, export = download (CSV / Excel).
 *  - `reports_distributor` "Distributor Reports"  same.
 *  - `reports_officer`     "Officer Reports"      same.
 * A report type is listed / viewable / exportable only when the caller ALSO holds the list permission(s) of the
 * section whose data it shows (`ReportTypeInfo.sectionKeys`, §1.5 "exports include only data within the admin's
 * permitted sections"); otherwise 403 "Missing permission: …". Data scope: OWN when the report permission OR a section
 * permission is OWN, applied exactly as that section's list endpoint (farmers / distributors / officers / meetings /
 * tasks you created…).
 *
 * Dates: `from` / `to` are IST dates `YYYY-MM-DD`. Messages (422): to < from → body.to "End date cannot be earlier than
 * start date."; required and missing → body.from "Choose a date range."; longer than `maxRangeMonths` → body.to "Date
 * range cannot be more than N months." (Farmer 12 and Distributor 12 by Settings; Officer: no maximum by default).
 *
 * Exports: CSV (UTF-8 BOM) or Excel (.xlsx), never PDF (no PDF library in the project; the UI offers "Print / Save as
 * PDF" of the on-screen page instead). Every export is a `ReportExport` row (audited REPORT_EXPORTED). Small exports
 * (≤ Settings → reports.backgroundAboveRows rows) are READY in the same request (200); larger ones are QUEUED (202,
 * message "Your report is being prepared. You will be notified when it is ready.") and the bell gets
 * REPORT_EXPORT_READY_ADMIN / REPORT_EXPORT_FAILED_ADMIN (deep link REPORT_EXPORT {exportId, app}) →
 * `/reports/<app>?export=<exportId>`. Files are kept Settings → reports.exportRetentionDays days, then EXPIRED.
 */

type Query = Record<string, string | number | boolean | undefined>;
const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);

export type { ExportFormat };

export type ReportApp = 'farmer' | 'distributor' | 'officer';
export const REPORT_APPS: ReportApp[] = ['farmer', 'distributor', 'officer'];
export const REPORT_APP_LABEL: Record<ReportApp, string> = {
  farmer: 'Farmer Reports',
  distributor: 'Distributor Reports',
  officer: 'Officer Reports',
};

/** Route guard (list) and download (export) permission of each report family. */
export const REPORT_PERMISSIONS: Record<ReportApp, { list: string; export: string }> = {
  farmer: { list: 'reports_farmer:list', export: 'reports_farmer:export' },
  distributor: { list: 'reports_distributor:list', export: 'reports_distributor:export' },
  officer: { list: 'reports_officer:list', export: 'reports_officer:export' },
};

/** Admin Panel route of each family (the bell deep link REPORT_EXPORT opens `${REPORT_ROUTES[app]}?export=<id>`). */
export const REPORT_ROUTES: Record<ReportApp, string> = {
  farmer: '/reports/farmer',
  distributor: '/reports/distributor',
  officer: '/reports/officer',
};

// ── Report definitions ──────────────────────────────────────────────────────────────────────────────────────────

/** A choice in a select / multi filter (value sent as is; multi = comma list). */
export interface ReportOption {
  value: string;
  label: string;
}

/** Master lists a `master` filter may use; their values come from `reportsApi.options().masters`. */
export type ReportMasterList =
  | 'complaint_type'
  | 'query_type'
  | 'task_priority'
  | 'task_category'
  | 'distributor_task_type'
  | 'visit_purpose_officer'
  | 'visit_purpose_distributor';

/**
 * How the UI renders a filter. The query parameter name is `key`.
 *  - location: LocationFilter (any level; shown only with locations:list) → uuid
 *  - officer / distributor: search picker over `reportsApi.lookup` → uuid
 *  - tier / designation / crop / product: select from `reportsApi.options()` → uuid
 *  - master: select from `options().masters[master]` → uuid
 *  - select: one of `options` (`defaultValue` preselected; required → no empty choice)
 *  - multi: several of `options` → comma list
 */
export type ReportFilterKind =
  'location' | 'officer' | 'distributor' | 'tier' | 'designation' | 'crop' | 'product' | 'master' | 'select' | 'multi';

export interface ReportFilterDef {
  key: string;
  label: string;
  kind: ReportFilterKind;
  options?: ReportOption[];
  master?: ReportMasterList;
  required?: boolean;
  defaultValue?: string;
}

/** Cell kinds: values are numbers for number / money (rupees, 2 decimals) / percent (1 decimal) / duration (seconds). */
export type ReportColumnKind = 'text' | 'number' | 'money' | 'percent' | 'duration' | 'date' | 'datetime' | 'boolean' | 'status';

export interface ReportColumn {
  key: string;
  label: string;
  kind: ReportColumnKind;
  /** kind 'status': enum value → label (the cell holds the raw value). */
  labels?: Record<string, string>;
}

export interface ReportTypeInfo {
  /** Unique across apps, e.g. FARMERS, FARMER_SALES, OFFICER_TASKS (see the contract catalog). */
  type: string;
  app: ReportApp;
  title: string;
  description: string;
  /** Section permissions the report needs besides the report permission (already held by the caller when listed). */
  sectionKeys: string[];
  /** The date the range applies to (e.g. "Registered on"); null = snapshot report without a date range. */
  date: { label: string; required: boolean } | null;
  /** Maximum range in months (from Settings); null = no maximum. */
  maxRangeMonths: number | null;
  filters: ReportFilterDef[];
  /** Columns of the default (first `groupBy`) layout; a result's own `columns` are authoritative. */
  columns: ReportColumn[];
  formats: ExportFormat[];
  /** The caller holds the family's :export permission (download buttons). */
  canExport: boolean;
}

/** Filter values for /reports/options (incl. inactive ones, flagged). */
export interface ReportOptions {
  tiers: (NamedRef & { isActive: boolean })[];
  designations: (NamedRef & { isActive: boolean })[];
  crops: (NamedRef & { isActive: boolean })[];
  products: (NamedRef & { code: string; isActive: boolean })[];
  masters: Record<ReportMasterList, (NamedRef & { isActive: boolean })[]>;
}

/** An Officer / Distributor found by `lookup`. `detail` = designation (officer) or tier (distributor). */
export interface ReportPartyRef {
  id: string;
  code: string;
  name: string;
  detail: string | null;
}

export type ReportCell = string | number | boolean | null;

export interface ReportSummaryItem {
  key: string;
  label: string;
  value: number;
  kind: 'number' | 'money' | 'percent';
}

/** A viewed report page. `summary` covers ALL rows of the filters, `rows` only the page. */
export interface ReportResult {
  type: string;
  app: ReportApp;
  title: string;
  period: { from: string | null; to: string | null };
  columns: ReportColumn[];
  summary: ReportSummaryItem[];
  rows: Record<string, ReportCell>[];
  generatedAt: string;
}

// ── Exports ─────────────────────────────────────────────────────────────────────────────────────────────────────

export type ReportExportStatus = 'QUEUED' | 'PROCESSING' | 'READY' | 'FAILED' | 'EXPIRED';
export const REPORT_EXPORT_STATUS_LABEL: Record<ReportExportStatus, string> = {
  QUEUED: 'Waiting',
  PROCESSING: 'Preparing',
  READY: 'Ready',
  FAILED: 'Failed',
  EXPIRED: 'Expired',
};

export interface ReportExport {
  id: string;
  app: ReportApp;
  type: string;
  /** Report title at the time of the request. */
  title: string;
  format: ExportFormat;
  status: ReportExportStatus;
  /** The filters used (dates included), as sent. */
  filters: Record<string, string>;
  rowCount: number | null;
  fileName: string | null;
  sizeBytes: number | null;
  /** FAILED: the reason shown to the user. */
  error: string | null;
  requestedAt: string;
  completedAt: string | null;
  /** READY: when the file is removed. */
  expiresAt: string | null;
}

export interface ReportExportInput {
  format: ExportFormat;
  /** Same keys as the view query (from, to, filter keys); page / limit ignored. */
  filters: Record<string, string>;
}

export const BACKGROUND_EXPORT_MESSAGE = 'Your report is being prepared. You will be notified when it is ready.';

// ── API ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export const reportsApi = {
  /** reports_<app>:list (else 403). The report types the caller may use, in catalog order. */
  types: (app: ReportApp) => one(api.get<ReportTypeInfo[]>('/reports/types', { params: { app } })),
  /** Any reports_*:list. Values for tier / designation / crop / product / master filters. */
  options: () => one(api.get<ReportOptions>('/reports/options')),
  /**
   * Any reports_*:list. Query: kind (officer | distributor), search (name / code / mobile; may be empty). ≤ 20 live
   * profiles (any status), by name.
   */
  lookup: (query: { kind: 'officer' | 'distributor'; search?: string }, signal?: AbortSignal) =>
    one(api.get<ReportPartyRef[]>('/reports/lookup', { params: query, signal })),
  /**
   * reports_<app>:list + the type's sectionKeys. Query: from, to, the type's filter keys, page, limit (default 20, ≤ 100).
   * Unknown type → 404 "Report not found."; an unknown filter value → 422 query.<key>. Returns `{ data, meta }`.
   */
  view: (type: string, query: Query, signal?: AbortSignal) =>
    api.get<ReportResult>(`/reports/${encodeURIComponent(type)}`, { params: query, signal }),
  /**
   * reports_<app>:export + sectionKeys. 200 with a READY export (download it now) or 202 with a QUEUED one
   * (BACKGROUND_EXPORT_MESSAGE). 422 body.format / dates / filters; 422 "There is nothing to export for these filters.";
   * 422 "Too many rows to export (N). Narrow the filters to 100,000 or fewer."; 409 "You already have 3 reports being
   * prepared. Please wait until one is ready.". Audited REPORT_EXPORTED.
   */
  export: (type: string, body: ReportExportInput) => one(api.post<ReportExport>(`/reports/${encodeURIComponent(type)}/export`, body)),
  /**
   * Any reports_*:export. The caller's OWN exports only, newest first. Query: app, status (comma list), page, limit
   * (default 10, ≤ 50). Returns `{ data, meta }`.
   */
  exports: (query: Query, signal?: AbortSignal) => api.get<ReportExport[]>('/reports/exports', { params: query, signal }),
  /** Any reports_*:export. Own export only, else 404 "Export not found.". */
  getExport: (id: string) => one(api.get<ReportExport>(`/reports/exports/${id}`)),
  /**
   * reports_<app>:export + sectionKeys re-checked (403 when lost). READY only: 409 "This file is not ready yet." /
   * EXPIRED → 409 "This file has expired. Prepare the report again.". A short-lived signed link (5 min). Audited
   * REPORT_EXPORT_DOWNLOADED.
   */
  downloadUrl: (id: string) => one(api.post<{ fileUrl: string; expiresInSec: number }>(`/reports/exports/${id}/download`)),
  /** Gets a download link and starts the browser download. */
  async download(id: string): Promise<void> {
    const { fileUrl } = await reportsApi.downloadUrl(id);
    const a = document.createElement('a');
    a.href = fileUrl;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  },
};
