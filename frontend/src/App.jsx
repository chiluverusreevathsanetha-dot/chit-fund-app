import { Suspense, lazy, useState } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { APP_ROUTES } from './constants/routes';
import {
  CardSkeleton,
  Spinner,
  TableSkeleton,
  ToastProvider,
} from './components/ui';
import { DashboardProvider } from './data/DashboardContext';
import { AdminLayout } from './layouts/AdminLayout';

const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const MembersPage = lazy(() =>
  import('./pages/MembersPage').then((m) => ({ default: m.MembersPage }))
);
const ChitGroupsPage = lazy(() =>
  import('./pages/ChitGroupsPage').then((m) => ({ default: m.ChitGroupsPage }))
);
const CollectionsPage = lazy(() =>
  import('./pages/CollectionsPage').then((m) => ({ default: m.CollectionsPage }))
);
const InitialPaymentsPage = lazy(() =>
  import('./pages/InitialPaymentsPage').then((m) => ({ default: m.InitialPaymentsPage }))
);
const AuctionsRecipientsPage = lazy(() =>
  import('./pages/AuctionsRecipientsPage').then((m) => ({ default: m.AuctionsRecipientsPage }))
);
const DividendsPage = lazy(() =>
  import('./pages/DividendsPage').then((m) => ({ default: m.DividendsPage }))
);
const PayoutsPage = lazy(() =>
  import('./pages/PayoutsPage').then((m) => ({ default: m.PayoutsPage }))
);
const NotificationsPage = lazy(() =>
  import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage }))
);
const TransactionsPage = lazy(() =>
  import('./pages/TransactionsPage').then((m) => ({ default: m.TransactionsPage }))
);
const ReportsPage = lazy(() =>
  import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage }))
);
const AuditLogsPage = lazy(() =>
  import('./pages/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);

function RouteLoadingFallback() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading module">
      <div className="flex items-center justify-between">
        <Spinner label="Loading workspace module..." />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </div>
      <TableSkeleton rows={5} columns={5} />
    </div>
  );
}

function AppShell() {
  const navigate = useNavigate();
  const [selectedSearchItem, setSelectedSearchItem] = useState(null);
  const [targetGroupId, setTargetGroupId] = useState(null);
  const [targetMemberId, setTargetMemberId] = useState(null);

  function handleSearchSelect(item) {
    setSelectedSearchItem(item);
    if (item.type === 'group') {
      navigate(APP_ROUTES.CHIT_GROUPS);
      return;
    }
    if (item.type === 'member') {
      navigate(APP_ROUTES.MEMBERS);
      return;
    }
    navigate(APP_ROUTES.DASHBOARD);
  }

  return (
    <AdminLayout onSelectSearchResult={handleSearchSelect}>
      <Suspense fallback={<RouteLoadingFallback />}>
        <Routes>
          <Route
            path={APP_ROUTES.DASHBOARD}
            element={
              <DashboardPage
                selectedSearchItem={selectedSearchItem}
                onClearSearchSelection={() => setSelectedSearchItem(null)}
              />
            }
          />
          <Route
            path={APP_ROUTES.MEMBERS}
            element={
              <MembersPage
                selectedSearchItem={selectedSearchItem}
                onClearSearchSelection={() => setSelectedSearchItem(null)}
                initialMemberId={targetMemberId}
                onClearInitialMemberId={() => setTargetMemberId(null)}
                onOpenGroupById={(groupId) => setTargetGroupId(groupId)}
              />
            }
          />
          <Route
            path={APP_ROUTES.CHIT_GROUPS}
            element={
              <ChitGroupsPage
                selectedSearchItem={selectedSearchItem}
                onClearSearchSelection={() => setSelectedSearchItem(null)}
                initialGroupId={targetGroupId}
                onClearInitialGroupId={() => setTargetGroupId(null)}
                onOpenMemberById={(memberId) => setTargetMemberId(memberId)}
              />
            }
          />
          <Route path={APP_ROUTES.MONTHLY_COLLECTIONS} element={<CollectionsPage />} />
          <Route path={APP_ROUTES.INITIAL_PAYMENTS} element={<InitialPaymentsPage />} />
          <Route path={APP_ROUTES.AUCTIONS_RECIPIENTS} element={<AuctionsRecipientsPage />} />
          <Route path={APP_ROUTES.DIVIDENDS} element={<DividendsPage />} />
          <Route path={APP_ROUTES.PAYOUTS} element={<PayoutsPage />} />
          <Route path={APP_ROUTES.NOTIFICATIONS} element={<NotificationsPage />} />
          <Route path={APP_ROUTES.TRANSACTIONS} element={<TransactionsPage />} />
          <Route path={APP_ROUTES.REPORTS} element={<ReportsPage />} />
          <Route path={APP_ROUTES.AUDIT_LOGS} element={<AuditLogsPage />} />
          <Route path={APP_ROUTES.SETTINGS} element={<SettingsPage />} />
          <Route path="*" element={<Navigate to={APP_ROUTES.DASHBOARD} replace />} />
        </Routes>
      </Suspense>
    </AdminLayout>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <DashboardProvider>
        <AppShell />
      </DashboardProvider>
    </ToastProvider>
  );
}
