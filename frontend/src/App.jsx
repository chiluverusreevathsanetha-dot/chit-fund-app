import { useState } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { APP_ROUTES } from './constants/routes';
import { ToastProvider } from './components/ui';
import { DashboardProvider } from './data/DashboardContext';
import { AdminLayout } from './layouts/AdminLayout';
import { DashboardPage } from './pages/DashboardPage';
import { PlannedRoutePage } from './pages/PlannedRoutePage';

const PLANNED_MODULES = [
  {
    path: APP_ROUTES.MEMBERS,
    title: 'Members',
    phaseLabel: 'Scheduled for Phase 3',
    summary:
      'Member directory, mandatory phone validation, address records, multi-group enrollments, and member-level ledger statements will be implemented in Phase 3.',
  },
  {
    path: APP_ROUTES.CHIT_GROUPS,
    title: 'Chit Groups',
    phaseLabel: 'Scheduled for Phase 3',
    summary:
      'Friendship Chit and Auction Chit creation, group-specific commission and dividend rules, cycle dates, and enrollment management will be implemented in Phase 3.',
  },
  {
    path: APP_ROUTES.MONTHLY_COLLECTIONS,
    title: 'Monthly Collections',
    phaseLabel: 'Scheduled for Phase 4',
    summary:
      'Automated installment schedules, partial payment tracking, multi-obligation allocations, overdue flags, and printable receipts will be implemented in Phase 4.',
  },
  {
    path: APP_ROUTES.INITIAL_PAYMENTS,
    title: 'Initial Payments',
    phaseLabel: 'Scheduled for Phase 4',
    summary:
      'Configurable optional/mandatory initial payments with refundable, adjustable, separate-charge, and first-installment accounting treatments will be implemented in Phase 4.',
  },
  {
    path: APP_ROUTES.AUCTIONS_RECIPIENTS,
    title: 'Auctions & Recipients',
    phaseLabel: 'Scheduled for Phase 5',
    summary:
      'Monthly auction bid logging, configurable dividend calculations, winner eligibility, and Friendship Chit recipient rotation will be implemented in Phase 5.',
  },
  {
    path: APP_ROUTES.PAYOUTS,
    title: 'Payouts',
    phaseLabel: 'Scheduled for Phase 5',
    summary:
      'Independent payout approval and disbursement tracking (pending, approved, disbursed, failed) with method and reference details will be implemented in Phase 5.',
  },
  {
    path: APP_ROUTES.NOTIFICATIONS,
    title: 'Notifications',
    phaseLabel: 'Scheduled for Phase 5 & Phase 9',
    summary:
      'Manual and automated reminder logs with SMS (MSG91) and WhatsApp Business delivery status and retry tracking will be built in Phase 5 and connected in Phase 9.',
  },
  {
    path: APP_ROUTES.REPORTS,
    title: 'Reports',
    phaseLabel: 'Scheduled for Phase 6',
    summary:
      'Collection, outstanding, auction, payout, member, and group statement reports with PDF and Excel exports will be implemented in Phase 6.',
  },
  {
    path: APP_ROUTES.TRANSACTIONS,
    title: 'Transactions',
    phaseLabel: 'Scheduled for Phase 6',
    summary:
      'Complete append-only payment ledger, allocation breakdown, and compensating reversal records will be implemented in Phase 6.',
  },
  {
    path: APP_ROUTES.AUDIT_LOGS,
    title: 'Audit Logs',
    phaseLabel: 'Scheduled for Phase 6',
    summary:
      'Immutable admin activity logs tracking group edits, member updates, and financial corrections will be implemented in Phase 6.',
  },
  {
    path: APP_ROUTES.SETTINGS,
    title: 'Settings',
    phaseLabel: 'Scheduled for Phase 6',
    summary:
      'Organizer profile, default group calculation templates, reminder schedule preferences, and security settings will be implemented in Phase 6.',
  },
];

function AppShell() {
  const navigate = useNavigate();
  const [selectedSearchItem, setSelectedSearchItem] = useState(null);

  function handleSearchSelect(item) {
    if (item.type === 'group') {
      navigate(APP_ROUTES.CHIT_GROUPS);
      return;
    }
    setSelectedSearchItem(item);
    navigate(APP_ROUTES.DASHBOARD);
  }

  return (
    <AdminLayout onSelectSearchResult={handleSearchSelect}>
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
        {PLANNED_MODULES.map((mod) => (
          <Route
            key={mod.path}
            path={mod.path}
            element={
              <PlannedRoutePage
                title={mod.title}
                phaseLabel={mod.phaseLabel}
                summary={mod.summary}
              />
            }
          />
        ))}
        <Route path="*" element={<Navigate to={APP_ROUTES.DASHBOARD} replace />} />
      </Routes>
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
