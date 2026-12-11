import { http, api } from './client';

/**
 * Support operations (Admin Panel §6.5, §8.9, DA30; build step 15): farmer support tickets with team
 * assignment, threads, status and routing; the Repeated Complaints queue; ticket type rules (routing and
 * photo requirement per Complaint / Query Type); Distributor queries; the farmer record's Support tab.
 * RBAC modules: `support_tickets` (list / view / create = reply or internal note / edit = assign, status,
 * type rules / export) and `distributor_queries` (list / view / create = reply / edit = close).
 */

type Query = Record<string, string | number | boolean | undefined>;
const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);

export type Person = { id: string; name: string };

export type RequestType = 'COMPLAINT' | 'QUERY';
export type TicketStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
/** Where a new ticket goes: Schedule Query → the farmer's Officer; Crop Disease / Problem → crop expert; others → central support. */
export type TicketRoute = 'OFFICER' | 'CROP_EXPERT' | 'CENTRAL';

export interface TicketFarmerRef {
  id: string;
  code: string;
  name: string;
  mobile: string;
  villagePath: string;
}

/** One row of GET /support-tickets, /support-tickets/repeated and /farmers/:id/tickets. */
export interface SupportTicket {
  id: string;
  /** SCT-TKT-YYYYMMDD-XXXX (IST date of creation, per-day sequence). */
  ticketNo: string;
  requestType: RequestType;
  /** Complaint Type or Query Type (master value). */
  type: { id: string; name: string };
  subject: string;
  status: TicketStatus;
  route: TicketRoute;
  farmer: TicketFarmerRef;
  /** The farmer's Officer when the ticket was raised (route OFFICER), else null. */
  officer: { id: string; code: string; name: string } | null;
  assignee: Person | null;
  crop: { id: string; name: string } | null;
  plantationId: string | null;
  /** 3rd and later complaint of the same Complaint Type by the same farmer (Admin Panel only). */
  isRepeated: boolean;
  /** For a repeated complaint: how many complaints of this type the farmer had raised, this one included. */
  repeatCount: number | null;
  messageCount: number;
  lastMessageAt: string;
  createdAt: string;
  resolvedAt: string | null;
  closedAt: string | null;
}

export type TicketAuthorKind = 'FARMER' | 'ADMIN' | 'OFFICER' | 'SYSTEM';
export interface TicketMessage {
  id: string;
  authorKind: TicketAuthorKind;
  author: Person | null;
  body: string;
  /** Internal note: visible to the team only, never to the farmer. */
  internal: boolean;
  /** TICKET_PHOTO file keys (open with the files API). */
  photoKeys: string[];
  createdAt: string;
}
export interface TicketHistoryItem {
  id: string;
  /** CREATED, ASSIGNED, UNASSIGNED, STATUS_CHANGED, REOPENED, AUTO_CLOSED */
  event: string;
  from: string | null;
  to: string | null;
  by: Person | null;
  note: string | null;
  at: string;
}
export interface SupportTicketDetail extends SupportTicket {
  description: string;
  /** TICKET_PHOTO keys attached when the ticket was raised. */
  photoKeys: string[];
  /** TICKET_VOICE key, when voice notes are on and one was recorded. */
  voiceKey: string | null;
  plantation: { id: string; farmName: string; plantationDate: string } | null;
  /** Earlier complaints of the same type by this farmer (for repeated complaints; empty otherwise). */
  earlierTickets: { id: string; ticketNo: string; status: TicketStatus; createdAt: string }[];
  messages: TicketMessage[];
  history: TicketHistoryItem[];
  /** For the "expected" check of assign / status changes. */
  updatedAt: string;
}

export interface TicketAssignee {
  id: string;
  name: string;
  email: string;
  openTickets: number;
}

/** Ticket type rules (routing + photo requirement) for every Complaint / Query Type master value. */
export interface TicketTypeRule {
  typeId: string;
  requestType: RequestType;
  name: string;
  isActive: boolean;
  route: TicketRoute;
  photoRequired: boolean;
}

export interface TicketCounts {
  open: number;
  inProgress: number;
  resolved: number;
  repeatedOpen: number;
  unassigned: number;
}

export const supportTicketsApi = {
  /**
   * Query: page, limit, search (ticket no, subject, farmer name / mobile / code), status (comma list; default
   * OPEN,IN_PROGRESS,RESOLVED), requestType, typeId, route, assigneeId (uuid | 'none' | 'me'), officerId,
   * repeated (bool), farmerId, locationId, from / to (created IST date), sortBy createdAt | lastMessageAt
   * (default lastMessageAt), sortOrder (default desc).
   */
  list: (query: Query, signal?: AbortSignal) => api.get<SupportTicket[]>('/support-tickets', { params: query, signal }),
  counts: () => one(api.get<TicketCounts>('/support-tickets/counts')),
  /** Repeated Complaints queue: repeated complaints only; same query as list (status default: all but CLOSED). */
  repeated: (query: Query, signal?: AbortSignal) => api.get<SupportTicket[]>('/support-tickets/repeated', { params: query, signal }),
  exportCsv: (query: Query) =>
    http
      .get<string>('/support-tickets/export', { params: { ...query, format: 'csv' }, headers: { Accept: 'text/csv, application/json' } })
      .then((r) => r.data),
  get: (id: string) => one(api.get<SupportTicketDetail>(`/support-tickets/${id}`)),
  /** Reply (to the farmer) or internal note: body 2–1000. A reply on an OPEN ticket moves it to IN_PROGRESS. */
  addMessage: (id: string, body: { body: string; internal?: boolean }) =>
    one(api.post<TicketMessage>(`/support-tickets/${id}/messages`, body)),
  /** assigneeId null = unassign. 409 when the ticket changed since expectedUpdatedAt or is CLOSED. */
  assign: (id: string, body: { assigneeId: string | null; expectedUpdatedAt?: string }) =>
    one(api.patch<SupportTicketDetail>(`/support-tickets/${id}/assign`, body)),
  /**
   * OPEN → IN_PROGRESS / RESOLVED / CLOSED; IN_PROGRESS → RESOLVED / CLOSED; RESOLVED → IN_PROGRESS / CLOSED; CLOSED is final.
   * note (≤ 500) is required for RESOLVED and CLOSED (10–500) and is shown to the farmer as a team message.
   */
  setStatus: (id: string, body: { status: Exclude<TicketStatus, 'OPEN'>; note?: string; expectedUpdatedAt?: string }) =>
    one(api.patch<SupportTicketDetail>(`/support-tickets/${id}/status`, body)),
  /**
   * Active admin users who may be assigned, with their open ticket counts. With `ticketId`: users who can list
   * AND open that ticket (support_tickets:list + :view with scope ALL, or OWN and they created the farmer, or
   * Super Admin). Without it (list filters): users who hold both with scope ALL, plus Super Admins.
   */
  assignees: (ticketId?: string) =>
    one(api.get<TicketAssignee[]>('/support-tickets/assignees', ticketId ? { params: { ticketId } } : undefined)),
  typeRules: () => one(api.get<TicketTypeRule[]>('/support-ticket-types')),
  /** support_tickets:edit. Replaces the rules of the listed types; unknown or non-support types → 422. */
  saveTypeRules: (rules: { typeId: string; route: TicketRoute; photoRequired: boolean }[]) =>
    one(api.put<TicketTypeRule[]>('/support-ticket-types', { rules })),
};

/** Farmer record Support tab (farmers:view + ownership, and support_tickets:list). Plain array, newest first. */
export const farmerTicketsApi = {
  list: (farmerId: string) => one(api.get<SupportTicket[]>(`/farmers/${farmerId}/tickets`)),
};

export type QueryStatus = 'OPEN' | 'REPLIED' | 'CLOSED';
export interface DistributorQuery {
  id: string;
  /** QRY-YYYYMMDD-XXXX (proposed). */
  queryNo: string;
  distributor: { id: string; code: string; businessName: string; tier: string | null; mobile: string };
  category: { id: string; name: string };
  subject: string;
  status: QueryStatus;
  messageCount: number;
  lastMessageAt: string;
  /** Who sent the last message. */
  lastMessageBy: 'DISTRIBUTOR' | 'ADMIN';
  createdAt: string;
  closedAt: string | null;
}
export interface QueryMessage {
  id: string;
  senderKind: 'DISTRIBUTOR' | 'ADMIN';
  author: Person | null;
  body: string;
  /** QUERY_ATTACHMENT file key (JPG / PNG / PDF). */
  attachment: { key: string; fileName: string } | null;
  createdAt: string;
}
export interface DistributorQueryDetail extends DistributorQuery {
  description: string;
  attachment: { key: string; fileName: string } | null;
  messages: QueryMessage[];
  closedBy: Person | null;
  closeReason: string | null;
  updatedAt: string;
}
export interface QueryCounts {
  open: number;
  replied: number;
  closed: number;
}

export const distributorQueriesApi = {
  /**
   * Query: page, limit, search (query no, subject, distributor name / code / mobile), status (comma list;
   * default OPEN,REPLIED), categoryId, distributorId, from / to (created IST date), sortBy createdAt |
   * lastMessageAt (default lastMessageAt), sortOrder (default desc).
   */
  list: (query: Query, signal?: AbortSignal) => api.get<DistributorQuery[]>('/distributor-queries', { params: query, signal }),
  counts: () => one(api.get<QueryCounts>('/distributor-queries/counts')),
  get: (id: string) => one(api.get<DistributorQueryDetail>(`/distributor-queries/${id}`)),
  /** Reply 10–1000, optional attachment (QUERY_ATTACHMENT key) → REPLIED, distributor notified. CLOSED → 409. */
  reply: (id: string, body: { body: string; attachmentFileKey?: string }) =>
    one(api.post<QueryMessage>(`/distributor-queries/${id}/messages`, body)),
  /** reason optional ≤ 500 → CLOSED, distributor notified. Already CLOSED → 409. */
  close: (id: string, reason?: string) =>
    one(api.post<DistributorQueryDetail>(`/distributor-queries/${id}/close`, reason ? { reason } : {})),
};

/** Admin Panel notifications (app ADMIN) for the signed-in user: GET /notification-centre (own only). */
export interface AdminNotification {
  id: string;
  type: string;
  title: string;
  message: string;
  createdAt: string;
  isRead: boolean;
  hasAttachments: boolean;
  /** Admin screens: SUPPORT_TICKET {ticketId}, DISTRIBUTOR_QUERY {queryId}. */
  deepLink: { screen: string; params?: Record<string, string> } | null;
}
export const notificationCentreApi = {
  list: (query: { page?: number; limit?: number; unread?: boolean } = {}) =>
    api.get<AdminNotification[]>('/notification-centre', { params: query }),
  unreadCount: () => one(api.get<{ count: number }>('/notification-centre/unread-count')),
  markRead: (id: string) => one(api.patch<unknown>(`/notification-centre/${id}/read`)),
  markAllRead: () => one(api.patch<unknown>('/notification-centre/read-all')),
};
