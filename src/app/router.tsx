import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { createBrowserRouter, Navigate } from 'react-router';
import { GuestRoute, ProtectedRoute } from '@/components/access/ProtectedRoute';
import { AppLayout } from '@/components/layout/AppLayout';
import { FullPageSpinner } from '@/components/common/Spinner';
import { LoginPage } from '@/pages/auth/LoginPage';
import { ForgotPasswordPage } from '@/pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from '@/pages/auth/ResetPasswordPage';
import { NotFoundPage } from '@/pages/errors/NotFoundPage';
import { RouteErrorPage } from '@/pages/errors/RouteErrorPage';

/** Admin screens are split into their own chunks and downloaded the first time they are opened. */
function lazyPage<M extends Record<string, unknown>>(load: () => Promise<M>, name: keyof M) {
  return lazy(async () => ({ default: (await load())[name] as ComponentType }));
}
const SupportTicketsPage = lazyPage(() => import('@/pages/support/SupportTicketsPage'), 'SupportTicketsPage');
const RepeatedComplaintsPage = lazyPage(() => import('@/pages/support/RepeatedComplaintsPage'), 'RepeatedComplaintsPage');
const DistributorQueriesPage = lazyPage(() => import('@/pages/support/DistributorQueriesPage'), 'DistributorQueriesPage');
const DashboardPage = lazyPage(() => import('@/pages/dashboard/DashboardPage'), 'DashboardPage');
const ProfilePage = lazyPage(() => import('@/pages/ProfilePage'), 'ProfilePage');
const UsersPage = lazyPage(() => import('@/pages/users/UsersPage'), 'UsersPage');
const UserDetailPage = lazyPage(() => import('@/pages/users/UserDetailPage'), 'UserDetailPage');
const RolesPage = lazyPage(() => import('@/pages/roles/RolesPage'), 'RolesPage');
const RoleDetailPage = lazyPage(() => import('@/pages/roles/RoleDetailPage'), 'RoleDetailPage');
const PermissionsPage = lazyPage(() => import('@/pages/permissions/PermissionsPage'), 'PermissionsPage');
const AuditLogsPage = lazyPage(() => import('@/pages/audit/AuditLogsPage'), 'AuditLogsPage');
// SCT modules
const LocationsPage = lazyPage(() => import('@/pages/masters/LocationsPage'), 'LocationsPage');
const DivisionsPage = lazyPage(() => import('@/pages/masters/LevelMasterPage'), 'DivisionsPage');
const DistrictsPage = lazyPage(() => import('@/pages/masters/LevelMasterPage'), 'DistrictsPage');
const TalukasPage = lazyPage(() => import('@/pages/masters/LevelMasterPage'), 'TalukasPage');
const VillagesPage = lazyPage(() => import('@/pages/masters/LevelMasterPage'), 'VillagesPage');
const TiersPage = lazyPage(() => import('@/pages/masters/TiersPage'), 'TiersPage');
const DesignationsPage = lazyPage(() => import('@/pages/masters/DesignationsPage'), 'DesignationsPage');
const OtherVillagesPage = lazyPage(() => import('@/pages/masters/OtherVillagesPage'), 'OtherVillagesPage');
const NotificationsPage = lazyPage(() => import('@/pages/engagement/NotificationsPage'), 'NotificationsPage');
const NotificationTemplatesPage = lazyPage(() => import('@/pages/engagement/NotificationTemplatesPage'), 'NotificationTemplatesPage');
const MasterListsPage = lazyPage(() => import('@/pages/masters/MasterListsPage'), 'MasterListsPage');
const SettingsPage = lazyPage(() => import('@/pages/masters/SettingsPage'), 'SettingsPage');
const OfficerFieldPermissionsPage = lazyPage(() => import('@/pages/masters/OfficerFieldPermissionsPage'), 'OfficerFieldPermissionsPage');
const OfficersPage = lazyPage(() => import('@/pages/profiles/OfficersPage'), 'OfficersPage');
const DistributorsPage = lazyPage(() => import('@/pages/profiles/DistributorsPage'), 'DistributorsPage');
const FarmersPage = lazyPage(() => import('@/pages/profiles/FarmersPage'), 'FarmersPage');
const FarmerDetailPage = lazyPage(() => import('@/pages/profiles/farmer/FarmerDetailPage'), 'FarmerDetailPage');
const UnassignedFarmersPage = lazyPage(() => import('@/pages/profiles/UnassignedFarmersPage'), 'UnassignedFarmersPage');
const DistributorHierarchyPage = lazyPage(() => import('@/pages/profiles/DistributorHierarchyPage'), 'DistributorHierarchyPage');
const FarmerEducationPage = lazyPage(() => import('@/pages/content/ContentPages'), 'FarmerEducationPage');
const DistributorLearningPage = lazyPage(() => import('@/pages/content/ContentPages'), 'DistributorLearningPage');
const KnowledgePage = lazyPage(() => import('@/pages/content/ContentPages'), 'KnowledgePage');
const TechnologyPage = lazyPage(() => import('@/pages/content/ContentPages'), 'TechnologyPage');
const CropGuidancePage = lazyPage(() => import('@/pages/content/ContentPages'), 'CropGuidancePage');
const BannersPage = lazyPage(() => import('@/pages/content/ContentPages'), 'BannersPage');
const CropsPage = lazyPage(() => import('@/pages/masters/CropsPage'), 'CropsPage');
const CropSchedulesPage = lazyPage(() => import('@/pages/content/CropSchedulesPage'), 'CropSchedulesPage');
const ProductsPage = lazyPage(() => import('@/pages/catalogue/ProductsPage'), 'ProductsPage');
const DistributorMapPage = lazyPage(() => import('@/pages/profiles/DistributorMapPage'), 'DistributorMapPage');
const DistributorVerificationPage = lazyPage(() => import('@/pages/profiles/DistributorVerificationPage'), 'DistributorVerificationPage');
const ScheduleMonitoringPage = lazyPage(() => import('@/pages/schedules/ScheduleMonitoringPage'), 'ScheduleMonitoringPage');
const ScheduleAlertsPage = lazyPage(() => import('@/pages/schedules/ScheduleAlertsPage'), 'ScheduleAlertsPage');
const MeetingsPage = lazyPage(() => import('@/pages/meetings/MeetingsPage'), 'MeetingsPage');
const OrdersPage = lazyPage(() => import('@/pages/commerce/OrdersPage'), 'OrdersPage');
const InvoicesPage = lazyPage(() => import('@/pages/commerce/InvoicesPage'), 'InvoicesPage');
const PaymentsPage = lazyPage(() => import('@/pages/commerce/PaymentsPage'), 'PaymentsPage');
const DistributorTasksPage = lazyPage(() => import('@/pages/field/DistributorTasksPage'), 'DistributorTasksPage');
const OfficerTasksPage = lazyPage(() => import('@/pages/field/OfficerTasksPage'), 'OfficerTasksPage');
const OfficerTaskReportsPage = lazyPage(() => import('@/pages/field/OfficerTaskReportsPage'), 'OfficerTaskReportsPage');
const DailyWorkReportsPage = lazyPage(() => import('@/pages/field/DailyWorkReportsPage'), 'DailyWorkReportsPage');
const OfficerDistributorMappingPage = lazyPage(
  () => import('@/pages/field/OfficerDistributorMappingPage'),
  'OfficerDistributorMappingPage',
);
// Step 18b: visits, visit requests, enquiries, critical farmers, weekly reports, recognition.
const FarmVisitsPage = lazyPage(() => import('@/pages/field/FarmVisitsPage'), 'FarmVisitsPage');
const FarmerVisitRequestsPage = lazyPage(() => import('@/pages/field/FarmVisitsPage'), 'FarmerVisitRequestsPage');
const OfficerVisitsPage = lazyPage(() => import('@/pages/field/OfficerVisitsPage'), 'OfficerVisitsPage');
const FarmerEnquiriesPage = lazyPage(() => import('@/pages/field/FarmerEnquiriesPage'), 'FarmerEnquiriesPage');
const CriticalFarmersPage = lazyPage(() => import('@/pages/field/CriticalFarmersPage'), 'CriticalFarmersPage');
const WeeklyReportsPage = lazyPage(() => import('@/pages/field/WeeklyReportsPage'), 'WeeklyReportsPage');
const RecognitionPage = lazyPage(() => import('@/pages/field/RecognitionPage'), 'RecognitionPage');
// Step 19: monitoring — area alerts (DA13), crop results (§6.7), dealer enquiries (§6.8), farmer ranking (§6.9).
const AreaAlertsPage = lazyPage(() => import('@/pages/monitoring/AreaAlertsPage'), 'AreaAlertsPage');
const CropResultsPage = lazyPage(() => import('@/pages/monitoring/CropResultsPage'), 'CropResultsPage');
const DealerEnquiriesPage = lazyPage(() => import('@/pages/monitoring/DealerEnquiriesPage'), 'DealerEnquiriesPage');
const FarmerRankingPage = lazyPage(() => import('@/pages/monitoring/FarmerRankingPage'), 'FarmerRankingPage');
// Step 20: Reports & Downloads (§10.3, DA31, A17). The SCT dashboard widgets live on the existing /dashboard page.
const FarmerReportsPage = lazyPage(() => import('@/pages/reports/ReportsPage'), 'FarmerReportsPage');
const DistributorReportsPage = lazyPage(() => import('@/pages/reports/ReportsPage'), 'DistributorReportsPage');
const OfficerReportsPage = lazyPage(() => import('@/pages/reports/ReportsPage'), 'OfficerReportsPage');

/** Permission check first, then the (possibly lazy) page. */
function ModulesRedirect() {
  const deleted = new URLSearchParams(window.location.search).get('tab') === 'deleted';
  return <Navigate to={`/permissions?tab=modules${deleted ? '&show=deleted' : ''}`} replace />;
}

function guarded(permission: string, page: ReactNode) {
  return (
    <ProtectedRoute permission={permission}>
      <Suspense fallback={<FullPageSpinner label="Loading…" />}>{page}</Suspense>
    </ProtectedRoute>
  );
}

/**
 * Every protected page names the permission it needs. The same keys guard the API routes and
 * the menus, so a user never sees a link to a page that would answer 403.
 */
export const router = createBrowserRouter([
  {
    errorElement: <RouteErrorPage />,
    children: [
      {
        element: <GuestRoute />,
        children: [
          { path: '/login', element: <LoginPage /> },
          { path: '/forgot-password', element: <ForgotPasswordPage /> },
        ],
      },
      // Reachable signed in or not: the link comes from an email.
      { path: '/reset-password', element: <ResetPasswordPage /> },
      {
        element: <ProtectedRoute />,
        children: [
          {
            element: <AppLayout />,
            errorElement: <RouteErrorPage />,
            children: [
              { index: true, element: <Navigate to="/dashboard" replace /> },
              { path: '/dashboard', element: guarded('dashboard:view', <DashboardPage />) },
              {
                path: '/profile',
                element: (
                  <Suspense fallback={<FullPageSpinner label="Loading…" />}>
                    <ProfilePage />
                  </Suspense>
                ),
              },
              { path: '/users', element: guarded('users:list', <UsersPage />) },
              { path: '/users/:id', element: guarded('users:view', <UserDetailPage />) },
              { path: '/roles', element: guarded('roles:list', <RolesPage />) },
              { path: '/roles/:id', element: guarded('roles:view', <RoleDetailPage />) },
              { path: '/permissions', element: guarded('permissions:list', <PermissionsPage />) },
              // Modules and Menus now live on the Permissions page; old links and bookmarks land there.
              { path: '/modules', element: <ModulesRedirect /> },
              { path: '/menus', element: <Navigate to="/permissions?tab=menus" replace /> },
              { path: '/audit-logs', element: guarded('audit_logs:list', <AuditLogsPage />) },
              { path: '/masters/locations', element: guarded('locations:list', <LocationsPage />) },
              { path: '/masters/divisions', element: guarded('locations:list', <DivisionsPage />) },
              { path: '/masters/districts', element: guarded('locations:list', <DistrictsPage />) },
              { path: '/masters/talukas', element: guarded('locations:list', <TalukasPage />) },
              { path: '/masters/villages', element: guarded('locations:list', <VillagesPage />) },
              { path: '/masters/tiers', element: guarded('tiers:list', <TiersPage />) },
              { path: '/masters/designations', element: guarded('designations:list', <DesignationsPage />) },
              { path: '/masters/other-villages', element: guarded('locations:list', <OtherVillagesPage />) },
              { path: '/masters/crops', element: guarded('crops:list', <CropsPage />) },
              { path: '/content/farmer-education', element: guarded('edu_farmer:list', <FarmerEducationPage />) },
              { path: '/content/distributor-learning', element: guarded('edu_distributor:list', <DistributorLearningPage />) },
              { path: '/content/knowledge', element: guarded('knowledge:list', <KnowledgePage />) },
              { path: '/content/technology', element: guarded('technology:list', <TechnologyPage />) },
              { path: '/content/crop-guidance', element: guarded('crop_guidance:list', <CropGuidancePage />) },
              { path: '/content/banners', element: guarded('banners:list', <BannersPage />) },
              { path: '/content/crop-schedules', element: guarded('crop_schedules:list', <CropSchedulesPage />) },
              { path: '/catalogue/products', element: guarded('products:list', <ProductsPage />) },
              { path: '/engagement/notifications', element: guarded('notifications:list', <NotificationsPage />) },
              { path: '/engagement/meetings', element: guarded('meetings:list', <MeetingsPage />) },
              {
                path: '/engagement/notification-templates',
                element: guarded('notification_templates:list', <NotificationTemplatesPage />),
              },
              { path: '/masters/lists', element: guarded('masters:list', <MasterListsPage />) },
              { path: '/masters/settings', element: guarded('settings:view', <SettingsPage />) },
              { path: '/masters/officer-field-permissions', element: guarded('masters:list', <OfficerFieldPermissionsPage />) },
              { path: '/profiles/officers', element: guarded('officers:list', <OfficersPage />) },
              { path: '/profiles/distributors', element: guarded('distributors:list', <DistributorsPage />) },
              { path: '/profiles/farmers', element: guarded('farmers:list', <FarmersPage />) },
              { path: '/profiles/farmers/:id', element: guarded('farmers:view', <FarmerDetailPage />) },
              // A sibling of /profiles/farmers, so the sidebar does not highlight "Farmers" as well.
              { path: '/profiles/unassigned-farmers', element: guarded('farmers:list', <UnassignedFarmersPage />) },
              { path: '/profiles/distributor-hierarchy', element: guarded('distributors:list', <DistributorHierarchyPage />) },
              { path: '/profiles/distributor-map', element: guarded('distributors:list', <DistributorMapPage />) },
              { path: '/profiles/distributor-verification', element: guarded('distributors:list', <DistributorVerificationPage />) },
              { path: '/profiles/schedule-monitoring', element: guarded('schedule_monitoring:list', <ScheduleMonitoringPage />) },
              { path: '/profiles/schedule-alerts', element: guarded('schedule_alerts:list', <ScheduleAlertsPage />) },
              { path: '/support/tickets', element: guarded('support_tickets:list', <SupportTicketsPage />) },
              { path: '/support/repeated-complaints', element: guarded('support_tickets:list', <RepeatedComplaintsPage />) },
              { path: '/support/distributor-queries', element: guarded('distributor_queries:list', <DistributorQueriesPage />) },
              { path: '/commerce/orders', element: guarded('orders:list', <OrdersPage />) },
              { path: '/commerce/invoices', element: guarded('invoices:list', <InvoicesPage />) },
              { path: '/commerce/payments', element: guarded('payments:list', <PaymentsPage />) },
              // Step 18a: Field Work (tasks, task reports, daily work reports, officer–distributor mapping).
              { path: '/field/distributor-tasks', element: guarded('distributor_tasks:list', <DistributorTasksPage />) },
              { path: '/field/officer-tasks', element: guarded('officer_tasks:list', <OfficerTasksPage />) },
              { path: '/field/officer-task-reports', element: guarded('officer_task_reports:list', <OfficerTaskReportsPage />) },
              { path: '/field/daily-work-reports', element: guarded('officer_daily_reports:list', <DailyWorkReportsPage />) },
              {
                path: '/field/officer-distributor-mapping',
                element: guarded('officer_distributor_map:list', <OfficerDistributorMappingPage />),
              },
              // Step 18b: visits & visit requests (DA24), officer visits & enquiries (A11–A12), critical farmers (A13),
              // weekly distributor reports (A14), recognition (A15).
              { path: '/field/farm-visits', element: guarded('farm_visits:list', <FarmVisitsPage />) },
              { path: '/profiles/farmer-visit-requests', element: guarded('farm_visits:list', <FarmerVisitRequestsPage />) },
              { path: '/field/officer-visits', element: guarded('officer_visits:list', <OfficerVisitsPage />) },
              { path: '/field/farmer-enquiries', element: guarded('officer_visits:list', <FarmerEnquiriesPage />) },
              { path: '/field/critical-farmers', element: guarded('critical_farmers:list', <CriticalFarmersPage />) },
              { path: '/field/weekly-reports', element: guarded('weekly_reports:list', <WeeklyReportsPage />) },
              { path: '/field/recognition', element: guarded('recognitions:list', <RecognitionPage />) },
              // Step 19: Monitoring (the Distributor Location Map stays at /profiles/distributor-map).
              { path: '/monitoring/area-alerts', element: guarded('area_alerts:list', <AreaAlertsPage />) },
              { path: '/monitoring/crop-results', element: guarded('crop_results:list', <CropResultsPage />) },
              { path: '/monitoring/dealer-enquiries', element: guarded('dealer_enquiries:list', <DealerEnquiriesPage />) },
              { path: '/monitoring/farmer-ranking', element: guarded('farmer_ranking:list', <FarmerRankingPage />) },
              // Step 20: Reports (Downloads are listed on each page; the bell opens /reports/<app>?export=<exportId>).
              { path: '/reports/farmer', element: guarded('reports_farmer:list', <FarmerReportsPage />) },
              { path: '/reports/distributor', element: guarded('reports_distributor:list', <DistributorReportsPage />) },
              { path: '/reports/officer', element: guarded('reports_officer:list', <OfficerReportsPage />) },
              { path: '*', element: <NotFoundPage /> },
            ],
          },
        ],
      },
    ],
  },
]);
