import { api } from './client';
import type { AdminOrderStatus, AreaResult, PaymentModeCode } from './commerce.api';
import type { AreaAlertType } from './monitoring.api';
import type { NamedRef } from './tasks.api';

/**
 * SCT dashboard (build step 20): Admin Panel §5 "Super Admin Dashboard", DA01 (Distributor part) and A01 (Officer part).
 * The RBAC starter widgets (`dashboardApi` in audit.api.ts: /dashboard/stats, /login-activity, /recent-activity) are
 * unchanged; these three endpoints add the SCT widgets next to them on the same /dashboard page.
 *
 * Access: every endpoint needs `dashboard:view` (the existing Dashboard permission). Each widget ALSO needs the list
 * permission of its section (see DASHBOARD_WIDGET_PERMISSIONS); without it the widget is `null` (hidden, never an error)
 * and nothing of that section is queried. Counts respect the OWN scope of that permission exactly like the section's
 * list endpoint (e.g. farmers:list OWN = farmers you created; orders:list OWN = buyer or supplier created by you).
 * Officer widgets never contain scores, rankings or KPIs (A01).
 *
 * Dates: `from` / `to` are IST dates `YYYY-MM-DD`, both optional (defaults per endpoint: farmers / distributors = the
 * current IST month from the 1st to today; officers = this IST week from Monday to today). to < from → 422 query.to
 * "End date cannot be earlier than start date."; more than 366 days → 422 query.to "Choose a period of at most 12 months.".
 * "now" widgets (open, pending, unassigned…) ignore the period; "…InPeriod" figures use it; "…Today" use the IST today.
 * Every figure is clickable in the UI and opens the related list pre-filtered through its URL (contract: link table).
 */

type Query = Record<string, string | number | boolean | undefined>;
const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);

export type DashboardView = 'overview' | 'farmers' | 'distributors' | 'officers';
export const DASHBOARD_VIEWS: DashboardView[] = ['overview', 'farmers', 'distributors', 'officers'];
export const DASHBOARD_VIEW_LABEL: Record<DashboardView, string> = {
  overview: 'Overview',
  farmers: 'Farmers',
  distributors: 'Distributors',
  officers: 'Officers',
};

/**
 * The permission(s) each widget needs besides `dashboard:view` (all of them). The UI uses this to decide which
 * view tabs to show before loading (a view with no permitted widget is hidden); the server applies the same table.
 */
export const DASHBOARD_WIDGET_PERMISSIONS = {
  farmers: {
    farmers: ['farmers:list'],
    registrations: ['farmers:list'],
    unassigned: ['farmers:list'],
    byDistrict: ['farmers:list'],
    'network.activeOfficers': ['officers:list'],
    'network.activeDistributors': ['distributors:list'],
    pendingContent: ['edu_farmer:list'],
    schedule: ['schedule_monitoring:list'],
    lateRegistrations: ['schedule_alerts:list'],
    tickets: ['support_tickets:list'],
    visitRequests: ['farm_visits:list'],
    cropResults: ['crop_results:list'],
    dealerEnquiries: ['dealer_enquiries:list'],
    topFarmers: ['farmer_ranking:list'],
  },
  distributors: {
    network: ['distributors:list'],
    verification: ['distributors:list'],
    farmersLinked: ['distributors:list', 'farmers:list'],
    products: ['products:list'],
    orders: ['orders:list'],
    farmerSales: ['invoices:list'],
    invoices: ['invoices:list'],
    payments: ['payments:list'],
    tasks: ['distributor_tasks:list'],
    farmVisits: ['farm_visits:list'],
    visitRequests: ['farm_visits:list'],
    learning: ['edu_distributor:list'],
    meetings: ['meetings:list'],
    queries: ['distributor_queries:list'],
    areaAlerts: ['area_alerts:list'],
    /** The map widget uses distributorsApi.map (profiles.api.ts) with the same tierId / locationId. */
    map: ['distributors:list'],
  },
  officers: {
    officers: ['officers:list'],
    tasksToday: ['officer_tasks:list'],
    taskReports: ['officer_task_reports:list'],
    visits: ['officer_visits:list'],
    criticalFarmers: ['critical_farmers:list'],
    distributors: ['officer_distributor_map:list'],
    weeklyReports: ['weekly_reports:list'],
    recognitions: ['recognitions:list'],
  },
} as const satisfies Record<Exclude<DashboardView, 'overview'>, Record<string, readonly string[]>>;

/** The period the figures were computed for (IST dates) and the IST "today" used for the …Today figures. */
export interface DashboardPeriod {
  from: string;
  to: string;
  today: string;
}

interface DashboardBase {
  period: DashboardPeriod;
  /** ISO date-time the figures were computed. */
  generatedAt: string;
}

/** A Distributor in dashboard tables (current values). */
export interface DashboardDistributorRef {
  id: string;
  /** DST-000001 */
  code: string;
  businessName: string;
  tier: NamedRef | null;
}

/** count + value (rupees, 2 decimals). */
export interface CountValue {
  count: number;
  value: number;
}

// ── Farmers view (§5 Farmers row + the Super Admin KPI row / charts) ─────────────────────────────────────────────

/** farmers:list (+OWN). Live farmers (deleted excluded) matching locationId. */
export interface FarmerTotalsWidget {
  /** Any status. */
  total: number;
  /** status ACTIVE. */
  active: number;
  /** total − active (suspended, pending, rejected, deactivated). */
  inactive: number;
  /** Registered (created) within the period. */
  newInPeriod: number;
  /** Registered within Settings → farmer.newBadgeDays (the "New" badge). */
  newBadge: number;
  newBadgeDays: number;
}

/** One bar: `label` = 'YYYY-MM-DD' (bucket day) or 'YYYY-MM' (bucket month). Empty buckets are included with 0. */
export interface TrendPoint {
  label: string;
  count: number;
}

/** farmers:list (+OWN). Registrations per IST day of the period (per month when the period is longer than 62 days). */
export interface RegistrationTrendWidget {
  bucket: 'day' | 'month';
  points: TrendPoint[];
}

/** farmers:list (+OWN). Same rule as the Unassigned Farmers queue (farmerManagementService.unassigned, missing = any). */
export interface UnassignedWidget {
  total: number;
  /** Officer reasons (no / inactive / not covering the village). */
  noOfficer: number;
  /** Distributor reasons (no / inactive / no area covering the village). */
  noDistributor: number;
}

/** `district` null = farmers whose village has no District ancestor. */
export interface DistrictCount {
  district: NamedRef | null;
  count: number;
}

/** farmers:list (+OWN). Top 10 Districts by live farmers (desc, then name); `others` = the rest together. */
export interface FarmersByDistrictWidget {
  top: DistrictCount[];
  others: number;
}

/** Each figure is null without its permission (officers:list / distributors:list). Live profiles with status ACTIVE. */
export interface NetworkWidget {
  activeOfficers: number | null;
  activeDistributors: number | null;
}

/** edu_farmer:list (OWN = farmers you created). Live ACTIVE farmers with ≥ 1 live mandatory farmer video / article not completed. */
export interface PendingContentWidget {
  farmers: number;
  /** Live (published) mandatory farmer items. */
  items: number;
}

/**
 * schedule_monitoring:list (+OWN = farmers you created). Plantation activities (superseded excluded) of live farmers.
 * Period figures use the due date; compliance = completed (incl. late) ÷ (completed + missed) × 100, 1 decimal, null
 * when both are 0 ("Activity Compliance" donut: completed / upcoming / missed).
 */
export interface ScheduleWidget {
  dueInPeriod: number;
  /** COMPLETED (on time + late). */
  completed: number;
  completedLate: number;
  missed: number;
  /** PENDING (Upcoming / Due Today). */
  upcoming: number;
  compliancePercent: number | null;
  dueToday: number;
  completedToday: number;
  /** Marked Missed today (missed_on = IST today). */
  missedToday: number;
}

/** schedule_alerts:list (+OWN). Late Registration alerts. */
export interface LateRegistrationWidget {
  /** Not CLOSED (OPEN + FOLLOWED_UP). */
  open: number;
  /** Created within the period (any status). */
  inPeriod: number;
}

/** support_tickets:list (+OWN = farmers you created). */
export interface TicketsWidget {
  open: number;
  inProgress: number;
  /** OPEN or IN_PROGRESS without an assignee. */
  unassigned: number;
  /** Repeated complaints not CLOSED. */
  repeatedOpen: number;
  createdInPeriod: number;
  resolvedInPeriod: number;
}

/** farm_visits:list (+OWN). Farmer visit requests to Distributors. */
export interface VisitRequestsWidget {
  /** SCHEDULED now. */
  scheduled: number;
  /** VISIT_DONE with the visit date in the period. */
  doneInPeriod: number;
  /** NOT_COMPLETED with the visit date in the period. */
  notCompletedInPeriod: number;
}

/** crop_results:list (+OWN). Submitted in the period (deleted-by-farmer included). */
export interface CropResultsWidget {
  inPeriod: number;
  /** Distinct farmers among them. */
  farmers: number;
}

/** dealer_enquiries:list (+OWN). */
export interface DealerEnquiriesWidget {
  /** Status NEW now. */
  new: number;
  /** NEW + UNDER_REVIEW + CONTACTED now. */
  active: number;
  /** Submitted in the period. */
  inPeriod: number;
}

/** farmer_ranking:list (+OWN). Top 5 by app visits in the period (ranking rules of step 19; ties share a rank). */
export interface TopFarmer {
  rank: number;
  farmer: { id: string; code: string; name: string };
  visits: number;
  totalTimeSec: number;
}

export interface FarmerDashboard extends DashboardBase {
  filters: { locationId: string | null };
  farmers: FarmerTotalsWidget | null;
  registrations: RegistrationTrendWidget | null;
  unassigned: UnassignedWidget | null;
  byDistrict: FarmersByDistrictWidget | null;
  /** Always present; its figures are null without permission. */
  network: NetworkWidget;
  pendingContent: PendingContentWidget | null;
  schedule: ScheduleWidget | null;
  lateRegistrations: LateRegistrationWidget | null;
  tickets: TicketsWidget | null;
  visitRequests: VisitRequestsWidget | null;
  cropResults: CropResultsWidget | null;
  dealerEnquiries: DealerEnquiriesWidget | null;
  topFarmers: TopFarmer[] | null;
}

// ── Distributors view (DA01) ──────────────────────────────────────────────────────────────────────────────────────

export interface AccountStatusCounts {
  total: number;
  active: number;
  pendingActivation: number;
  suspended: number;
  deactivated: number;
}

/** One row per active tier (tier sortOrder), plus inactive tiers that still have Distributors. */
export interface TierCount extends AccountStatusCounts {
  tier: NamedRef;
}

/** distributors:list (+OWN). Live Distributors matching tierId / locationId ("Distributor Network (Role-wise)"). */
export interface DistributorNetworkWidget {
  byTier: TierCount[];
  totals: AccountStatusCounts;
}

/** distributors:list (+OWN). Now. */
export interface VerificationWidget {
  /** verification_status PENDING_VERIFICATION. */
  pendingVerification: number;
  /** account_status PENDING_ACTIVATION. */
  pendingActivation: number;
  /** Profile change requests PENDING. */
  pendingChangeRequests: number;
}

/** distributors:list AND farmers:list (OWN of either = created by you). Live farmers by their current Distributor. */
export interface FarmersLinkedWidget {
  /** Live farmers linked to a matching live Distributor. */
  totalFarmers: number;
  /** Live farmers without a Distributor (ignores tierId / locationId). */
  withoutDistributor: number;
  /** Top 10 Distributors by linked farmers (desc, then code). */
  top: { distributor: DashboardDistributorRef; farmers: number }[];
}

/** products:list. Products (not packs). Pricing incomplete = active and not pricingComplete (as on the Products page). */
export interface ProductsWidget {
  active: number;
  inactive: number;
  pricingIncomplete: number;
}

/** orders:list (+OWN). Orders submitted in the period (DRAFT never counted); tierId = buyer tier, locationId = buyer. */
export interface OrdersWidget extends CountValue {
  byStatus: Record<AdminOrderStatus, number>;
  /** Now: supplier SCT Vedic Main Company and status SUBMITTED ("Orders to process"). */
  toProcess: number;
}

/** invoices:list (+OWN = seller created by you). Farmer sales confirmed in the period; tierId / locationId = the seller. */
export interface FarmerSalesWidget extends CountValue {
  byArea: Record<AreaResult, number>;
  /** "Sales Trend (Farmer Sales)": the 6 IST months ending with the month of `to`, oldest first, empty months 0. */
  trend: { month: string; count: number; value: number }[];
}

/** invoices:list (+OWN). Bills issued in the period. count / value = ACTIVE bills only. */
export interface InvoicesWidget {
  poi: CountValue;
  fsi: CountValue;
  /** Bills of the period cancelled since (both types). */
  cancelled: number;
}

/** payments:list (+OWN). Payments recorded in the period; value = amount; `percent` of the total amount (1 decimal). */
export interface PaymentsWidget {
  count: number;
  amount: number;
  byMode: { mode: PaymentModeCode; count: number; amount: number; percent: number }[];
  /** Reversals made in the period. */
  reversed: { count: number; amount: number };
}

/** distributor_tasks:list (+OWN = tasks you created). Task copies (one per Distributor) due in the period. */
export interface DistributorTasksWidget {
  pending: number;
  overdue: number;
  completed: number;
  completedLate: number;
  cancelled: number;
  /** Now: submitted reports NOT_REVIEWED (any due date). */
  toReview: number;
}

/** farm_visits:list (+OWN). Distributor farm visits made in the period. */
export interface FarmVisitsWidget {
  visits: number;
  locationMismatch: number;
}

/** farm_visits:list (+OWN). Now. */
export interface DistributorVisitRequestsWidget {
  /** Farmer → Distributor requests SCHEDULED. */
  scheduled: number;
  /** Farmer requests NOT_COMPLETED with the visit date in the period. */
  notCompletedInPeriod: number;
  /** Distributor → senior visit requests PENDING. */
  seniorPending: number;
}

/** edu_distributor:list. Distributor learning (DA01 "Educational Completion"). */
export interface LearningWidget {
  /** DIST_VIDEO completions in the period. */
  videosCompleted: number;
  /** Now: progress rows waiting for a Summary Note. */
  summaryNotesPending: number;
  /** DIST_ARTICLE completions (read) in the period. */
  articlesRead: number;
}

/** meetings:list (+OWN = meetings you created). Distributor meetings only. */
export interface MeetingsWidget {
  /** Scheduled, not cancelled, not yet ended. */
  upcoming: number;
  /** The next 3 by start time. */
  next: { id: string; title: string; startAt: string }[];
  /** The latest meeting that has ended (not cancelled): Meeting Participation Status (Joined / Not Joined). */
  last: { id: string; title: string; startAt: string; targeted: number; joined: number; notJoined: number } | null;
}

/** distributor_queries:list (+OWN). Now. */
export interface QueriesWidget {
  open: number;
  replied: number;
}

/** area_alerts:list (+OWN). */
export interface AreaAlertsWidget {
  /** Now: review status NEW. */
  new: number;
  newByType: Record<AreaAlertType, number>;
  /** Alerts with the sale in the period (any review status). */
  inPeriod: number;
}

export interface DistributorDashboard extends DashboardBase {
  filters: { tierId: string | null; locationId: string | null };
  network: DistributorNetworkWidget | null;
  verification: VerificationWidget | null;
  farmersLinked: FarmersLinkedWidget | null;
  products: ProductsWidget | null;
  orders: OrdersWidget | null;
  farmerSales: FarmerSalesWidget | null;
  invoices: InvoicesWidget | null;
  payments: PaymentsWidget | null;
  tasks: DistributorTasksWidget | null;
  farmVisits: FarmVisitsWidget | null;
  visitRequests: DistributorVisitRequestsWidget | null;
  learning: LearningWidget | null;
  meetings: MeetingsWidget | null;
  queries: QueriesWidget | null;
  areaAlerts: AreaAlertsWidget | null;
}

// ── Officers view (A01) — no performance scores, rankings or KPIs ────────────────────────────────────────────────

/** officers:list (+OWN = officers you created). Live officers. */
export interface OfficersWidget {
  total: number;
  byStatus: { ACTIVE: number; SUSPENDED: number; DEACTIVATED: number };
  /** Non-deactivated officers per designation (designation sortOrder; null = no designation last). */
  byDesignation: { designation: NamedRef | null; count: number }[];
}

/**
 * officer_tasks:list (+OWN = the officer was created by you). Today's tasks: not cancelled, start–end period overlapping
 * the IST today, plus tasks completed today; counted by current status (Completed Late separately).
 */
export interface OfficerTasksTodayWidget {
  pending: number;
  inProgress: number;
  completed: number;
  completedLate: number;
  overdue: number;
}

/** officer_task_reports:list (+OWN). Completion reports NOT_REVIEWED (any date). */
export interface TaskReportsWidget {
  awaitingReview: number;
}

/** officer_visits:list (+OWN). */
export interface OfficerVisitsWidget {
  /** Visits made today. */
  today: number;
  /** Visits made in the period (default this week). */
  inPeriod: number;
  locationMismatchInPeriod: number;
  /** Farmer Enquiries OPEN now. */
  openEnquiries: number;
  /** Assigned visits ASSIGNED now (pending). */
  pendingAssigned: number;
}

/** critical_farmers:list (+OWN = farmers you created). Now. */
export interface CriticalFarmersWidget {
  critical: number;
  high: number;
  /** HIGH or CRITICAL with follow-up status PENDING. */
  pendingFollowUp: number;
}

/** officer_distributor_map:list (+OWN = distributors you created). Live Distributors not DEACTIVATED. */
export interface OfficerDistributorsWidget {
  assigned: number;
  unassigned: number;
}

/** weekly_reports:list (+OWN). */
export interface WeeklyReportsWidget {
  /** SUBMITTED now. */
  awaitingReview: number;
  clarificationRequired: number;
  submittedInPeriod: number;
}

/** recognitions:list (+OWN = sent by you). The latest 5 sent. */
export interface RecentRecognition {
  id: string;
  title: string;
  category: 'EMPLOYEE_OF_THE_MONTH' | 'EMPLOYEE_OF_THE_QUARTER' | 'EMPLOYEE_OF_THE_YEAR';
  officer: { id: string; code: string; name: string };
  sentAt: string;
}

export interface OfficerDashboard extends DashboardBase {
  officers: OfficersWidget | null;
  tasksToday: OfficerTasksTodayWidget | null;
  taskReports: TaskReportsWidget | null;
  visits: OfficerVisitsWidget | null;
  criticalFarmers: CriticalFarmersWidget | null;
  distributors: OfficerDistributorsWidget | null;
  weeklyReports: WeeklyReportsWidget | null;
  recognitions: RecentRecognition[] | null;
}

// ── API ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export const sctDashboardApi = {
  /**
   * dashboard:view. Query: from, to (IST dates; default the current IST month), locationId (farmer's village is that
   * location or under it; unknown / deleted → 422 query.locationId "Choose a location."). Widgets per their permission.
   */
  farmers: (query: Query = {}, signal?: AbortSignal) => one(api.get<FarmerDashboard>('/dashboard/farmers', { params: query, signal })),
  /**
   * dashboard:view. Query: from, to (default the current IST month), tierId (Role; unknown → 422 query.tierId
   * "Choose a role."), locationId (a Distributor matches when one of its assigned areas is that location, lies under it
   * or contains it — as the Distributor Map; unknown → 422 query.locationId "Choose a location.").
   */
  distributors: (query: Query = {}, signal?: AbortSignal) =>
    one(api.get<DistributorDashboard>('/dashboard/distributors', { params: query, signal })),
  /** dashboard:view. Query: from, to (default this IST week, Monday → today). */
  officers: (query: Query = {}, signal?: AbortSignal) => one(api.get<OfficerDashboard>('/dashboard/officers', { params: query, signal })),
};
