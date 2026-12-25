import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  Clock,
  Eye,
  FileBarChart2,
  MoreHorizontal,
  Plus,
  Send,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { APP_ROUTES } from '../constants/routes';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTable,
  Dropdown,
  EmptyState,
  MetricCard,
  StatusBadge,
  useToast,
} from '../components/ui';
import { CollectionAnalyticsChart } from '../components/dashboard/CollectionAnalyticsChart';
import { SendReminderModal } from '../components/dashboard/SendReminderModal';
import { PayoutPreviewDrawer } from '../components/dashboard/PayoutPreviewDrawer';
import { RecordPaymentModal } from '../components/collections/RecordPaymentModal';
import { TransactionDetailDrawer } from '../components/collections/TransactionDetailDrawer';
import { ReceiptModal } from '../components/collections/ReceiptModal';
import { ReversePaymentModal } from '../components/collections/ReversePaymentModal';
import { useDashboardData } from '../data/DashboardContext';
import {
  cn,
  formatCurrency,
  formatDate,
  formatRelativeTime,
  formatShortDate,
} from '../utils/formatters';

const DUE_PRIORITY = {
  overdue: 0,
  partial: 1,
  pending: 2,
  upcoming: 3,
};

const ACTIVITY_ICON = {
  payment: ArrowDownLeft,
  payout: Wallet,
  reminder: Send,
};

export function DashboardPage({ selectedSearchItem, onClearSearchSelection }) {
  const navigate = useNavigate();
  const { addToast } = useToast();
  const {
    analyticsSeries,
    activities,
    allocations,
    allObligations,
    auctions,
    auditLogs,
    dividends,
    isReversed,
    metrics,
    notificationQueue,
    openObligations,
    openSchedules,
    payouts,
    queueMockReminder,
    reconciliation,
    recordPayment,
    referenceDate,
    reverseTransaction,
    transactions,
  } = useDashboardData();

  const [txnFilter, setTxnFilter] = useState('all');
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentScheduleId, setPaymentScheduleId] = useState('');
  const [reminderModalOpen, setReminderModalOpen] = useState(false);
  const [reminderScheduleId, setReminderScheduleId] = useState('');
  const [activeTransactionId, setActiveTransactionId] = useState(null);
  const [receiptTransaction, setReceiptTransaction] = useState(null);
  const [reversalTransaction, setReversalTransaction] = useState(null);
  const [payoutDrawerOpen, setPayoutDrawerOpen] = useState(false);

  const activeTransaction = useMemo(
    () => transactions.find((t) => t.id === activeTransactionId) || null,
    [activeTransactionId, transactions]
  );

  // Respond to global topbar search selection
  useEffect(() => {
    if (!selectedSearchItem) return;
    if (selectedSearchItem.type === 'transaction') {
      setActiveTransactionId(selectedSearchItem.payload.id);
      onClearSearchSelection?.();
    } else if (selectedSearchItem.type === 'schedule') {
      setPaymentScheduleId(selectedSearchItem.payload.id);
      setPaymentModalOpen(true);
      onClearSearchSelection?.();
    }
  }, [onClearSearchSelection, selectedSearchItem]);

  const sortedOpenDues = useMemo(() => {
    return openSchedules
      .filter((s) => s.dueDate <= '2026-12-31')
      .sort((a, b) => {
        const pDiff = (DUE_PRIORITY[a.status] ?? 9) - (DUE_PRIORITY[b.status] ?? 9);
        if (pDiff !== 0) return pDiff;
        return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
      });
  }, [openSchedules]);

  const filteredTransactions = useMemo(() => {
    if (txnFilter === 'all') return transactions.slice(0, 8);
    if (txnFilter === 'reversed') {
      return transactions.filter((txn) => txn.transactionType === 'reversal' || isReversed(txn.id));
    }
    return transactions.filter(
      (txn) => txn.status === txnFilter && !isReversed(txn.id) && txn.transactionType === 'receipt'
    );
  }, [isReversed, transactions, txnFilter]);

  function openRecordPaymentFor(scheduleId = '') {
    setPaymentScheduleId(scheduleId);
    setPaymentModalOpen(true);
  }

  function openReminderFor(scheduleId = '') {
    setReminderScheduleId(scheduleId);
    setReminderModalOpen(true);
  }

  const transactionColumns = [
    {
      key: 'receiptNumber',
      header: 'Receipt & date',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-medium text-ink-primary whitespace-nowrap">
            {row.receiptNumber}
          </p>
          <p className="mt-0.5 text-[11px] text-ink-secondary whitespace-nowrap">
            {formatDate(row.receivedAt)}
          </p>
        </div>
      ),
    },
    {
      key: 'memberName',
      header: 'Member & group',
      render: (row) => (
        <div>
          <p className="whitespace-nowrap text-[13px] font-medium text-ink-primary">
            {row.memberName}
          </p>
          <p className="whitespace-nowrap text-xs text-ink-secondary">
            {row.groupName}
            {row.cycleNumber ? ` · Cycle ${row.cycleNumber}` : ' · Initial'}
          </p>
        </div>
      ),
    },
    {
      key: 'paymentMethod',
      header: 'Method',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <span className="whitespace-nowrap text-xs text-ink-primary">{row.paymentMethod}</span>
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <span className="whitespace-nowrap font-semibold text-ink-primary tabular-nums">
          {row.transactionType === 'reversal' ? '-' : ''}
          {formatCurrency(row.amount)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <StatusBadge
          status={row.transactionType === 'reversal' || isReversed(row.id) ? 'reversed' : row.status}
        />
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => {
        const matchingOpen = openSchedules.find(
          (s) =>
            s.memberId === row.memberId &&
            s.groupId === row.groupId &&
            s.cycleNumber === row.cycleNumber
        );

        const items = [
          {
            key: 'details',
            label: 'View ledger details',
            icon: Eye,
            onClick: () => setActiveTransactionId(row.id),
          },
          {
            key: 'mock-receipt',
            label: 'Log receipt notice (simulated)',
            icon: Send,
            onClick: () =>
              addToast({
                title: `Receipt ${row.receiptNumber} notice logged`,
                description: `Simulated notification logged for ${row.memberName}. Live SMS/WhatsApp dispatch is inactive.`,
                variant: 'info',
              }),
          },
        ];

        if (matchingOpen) {
          items.push({ type: 'divider' });
          items.push({
            key: 'follow-up',
            label: `Record balance (${formatCurrency(matchingOpen.remainingAmount)})`,
            icon: Plus,
            onClick: () => openRecordPaymentFor(matchingOpen.id),
          });
        }

        return (
          <Dropdown
            align="right"
            widthClass="w-56"
            trigger={
              <button
                type="button"
                aria-label={`Actions for ${row.receiptNumber}`}
                className="inline-flex h-8 w-8 items-center justify-center rounded-control border border-transparent text-ink-secondary transition-colors hover:border-border hover:bg-canvas hover:text-ink-primary"
              >
                <MoreHorizontal className="h-4 w-4" strokeWidth={1.5} />
              </button>
            }
            items={items}
          />
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      {/* Page Title & Quick Actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink-primary">
            Operations overview
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            December 2026 cycle · {metrics.activeGroupCount} active chit groups under administration
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="secondary"
            leftIcon={Wallet}
            onClick={() => setPayoutDrawerOpen(true)}
          >
            Pending payouts ({metrics.pendingPayoutCount})
          </Button>
          <Button
            variant="secondary"
            leftIcon={Bell}
            onClick={() => openReminderFor('')}
          >
            Queue reminder
          </Button>
          <Button
            variant="primary"
            leftIcon={Plus}
            onClick={() => openRecordPaymentFor('')}
          >
            Record payment
          </Button>
        </div>
      </div>

      {/* Four Financial Metric Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Collected this month"
          value={formatCurrency(metrics.collectedThisMonth)}
          comparison={metrics.collectedComparison}
          tone={metrics.collectedTone}
        />
        <MetricCard
          label="Outstanding dues"
          value={formatCurrency(metrics.outstandingDues)}
          comparison={metrics.outstandingComparison}
          tone={metrics.outstandingTone}
        />
        <MetricCard
          label="Active chit groups"
          value={String(metrics.activeGroupCount)}
          comparison={metrics.activeGroupComparison}
          tone="neutral"
        />
        <MetricCard
          label="Pending payouts"
          value={formatCurrency(metrics.pendingPayoutAmount)}
          comparison={metrics.pendingPayoutComparison}
          tone="warning"
          onClick={() => setPayoutDrawerOpen(true)}
        />
      </div>

      {/* Analytics + Upcoming Due Dates */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="xl:col-span-8">
          <CollectionAnalyticsChart data={analyticsSeries} />
        </div>

        <div className="xl:col-span-4">
          <Card className="flex h-full flex-col">
            <CardHeader
              action={
                <span className="font-mono text-xs font-medium text-ink-secondary tabular-nums">
                  {sortedOpenDues.length} open
                </span>
              }
            >
              <CardTitle>Upcoming due dates</CardTitle>
              <CardDescription>Open member installments sorted by urgency</CardDescription>
            </CardHeader>

            <CardContent className="flex-1 p-0">
              {sortedOpenDues.length === 0 ? (
                <div className="p-5">
                  <EmptyState
                    icon={Clock}
                    title="All installments settled"
                    description="No overdue or upcoming open installments remain for this cycle."
                  />
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {sortedOpenDues.map((due) => (
                    <li key={due.id} className="px-5 py-3.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-ink-primary">
                            {due.memberName}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-ink-secondary">
                            {due.groupName} · Cycle {due.cycleNumber}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-sm font-semibold text-ink-primary tabular-nums">
                            {formatCurrency(due.remainingAmount)}
                          </p>
                          <div className="mt-1 flex justify-end">
                            <StatusBadge status={due.status} />
                          </div>
                        </div>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-ink-secondary">
                          Due {formatShortDate(due.dueDate)}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => openReminderFor(due.id)}
                          >
                            Remind
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => openRecordPaymentFor(due.id)}
                          >
                            Record
                          </Button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Recent Transactions + Recent Activity */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="xl:col-span-8">
          <Card>
            <CardHeader
              action={
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => navigate(APP_ROUTES.TRANSACTIONS)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline"
                  >
                    Full ledger
                    <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                  </button>
                  <div className="inline-flex rounded-control border border-border bg-canvas p-0.5">
                  {[
                    { id: 'all', label: 'All' },
                    { id: 'completed', label: 'Completed' },
                    { id: 'partial', label: 'Partial' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setTxnFilter(tab.id)}
                      className={cn(
                        'rounded-[6px] px-2.5 py-1 text-xs font-medium transition-colors duration-150',
                        txnFilter === tab.id
                          ? 'bg-surface text-ink-primary shadow-card'
                          : 'text-ink-secondary hover:text-ink-primary'
                      )}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                </div>
              }
            >
              <CardTitle>Recent transactions</CardTitle>
              <CardDescription>
                Immutable payment receipts linked to installment allocations · Click a row to inspect
              </CardDescription>
            </CardHeader>

            <DataTable
              columns={transactionColumns}
              data={filteredTransactions}
              tableClassName="min-w-full sm:min-w-[540px]"
              selectedId={activeTransaction?.id}
              onRowClick={(row) => setActiveTransactionId(row.id)}
              emptyTitle="No transactions in this filter"
              emptyDescription="Try switching back to All or record a new payment."
            />
          </Card>
        </div>

        <div className="xl:col-span-4">
          <Card className="h-full">
            <CardHeader>
              <CardTitle>Recent activity</CardTitle>
              <CardDescription>Latest admin ledger and reminder actions</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <ul className="divide-y divide-border">
                {activities.slice(0, 6).map((act) => {
                  const Icon = ACTIVITY_ICON[act.type] || Clock;
                  return (
                    <li key={act.id} className="flex items-start gap-3 px-5 py-3.5">
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-control border border-border bg-canvas text-ink-secondary">
                        <Icon className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-medium leading-5 text-ink-primary">
                          {act.title}
                        </p>
                        <p className="mt-0.5 text-xs leading-4 text-ink-secondary">{act.detail}</p>
                        <p className="mt-1 text-[11px] text-ink-secondary">
                          {act.actor} · {formatRelativeTime(act.timestamp)}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Phase 5 Synchronized Operations Summary: Auctions, Dividends, Payouts & Mock Queue */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Upcoming Auctions & Recent Results */}
        <Card className="flex flex-col">
          <CardHeader
            action={
              <button
                type="button"
                onClick={() => navigate(APP_ROUTES.AUCTIONS_RECIPIENTS)}
                className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline"
              >
                Auctions
                <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            }
          >
            <CardTitle>Auctions & dividends</CardTitle>
            <CardDescription>Upcoming cycles, results, and dividend pools</CardDescription>
          </CardHeader>
          <CardContent className="flex-1 space-y-3 text-xs">
            {auctions
              .filter((a) => a.status === 'open' || a.status === 'scheduled')
              .slice(0, 2)
              .map((auc) => (
                <div
                  key={auc.id}
                  className="flex items-center justify-between gap-2 rounded-control border border-border bg-canvas px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink-primary">
                      {auc.groupName} · Cycle {auc.cycleNumber}
                    </p>
                    <p className="text-[11px] text-ink-secondary">
                      Scheduled {formatDate(auc.auctionDate)}
                    </p>
                  </div>
                  <StatusBadge status={auc.status} />
                </div>
              ))}

            <div className="border-t border-border pt-2.5">
              <div className="flex items-center justify-between text-[11px] text-ink-secondary">
                <span>Recent dividend allocations</span>
                <button
                  type="button"
                  onClick={() => navigate(APP_ROUTES.DIVIDENDS)}
                  className="font-medium text-brand hover:underline"
                >
                  View all ({dividends.length})
                </button>
              </div>
              <ul className="mt-2 space-y-2">
                {dividends.slice(0, 2).map((div) => (
                  <li key={div.id} className="flex items-center justify-between gap-2">
                    <span className="truncate text-ink-primary">
                      {div.groupName} C{div.cycleNumber} · {formatCurrency(div.dividendPerMember)}/mem
                    </span>
                    <StatusBadge status={div.allocationStatus} />
                  </li>
                ))}
              </ul>
            </div>
          </CardContent>
        </Card>

        {/* Payouts Sync Card */}
        <Card className="flex flex-col">
          <CardHeader
            action={
              <button
                type="button"
                onClick={() => navigate(APP_ROUTES.PAYOUTS)}
                className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline"
              >
                Payouts
                <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            }
          >
            <CardTitle>Payout queue</CardTitle>
            <CardDescription>Pending approval, approved & failed disbursements</CardDescription>
          </CardHeader>
          <CardContent className="flex-1 space-y-2.5 text-xs">
            {payouts
              .filter((p) => p.status !== 'disbursed')
              .slice(0, 3)
              .map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-3 rounded-control border border-border bg-canvas px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-ink-primary">{p.recipientName}</p>
                    <p className="truncate text-[11px] text-ink-secondary">
                      {p.groupName} · Cycle {p.cycleNumber}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="font-semibold text-ink-primary tabular-nums whitespace-nowrap">
                      {formatCurrency(p.netPayableAmount ?? p.amount)}
                    </span>
                    <StatusBadge status={p.status} />
                  </div>
                </div>
              ))}
          </CardContent>
        </Card>

        {/* Notification Queue Summary Card */}
        <Card className="flex flex-col">
          <CardHeader
            action={
              <button
                type="button"
                onClick={() => navigate(APP_ROUTES.NOTIFICATIONS)}
                className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline"
              >
                Notification center
                <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            }
          >
            <CardTitle>Notification queue</CardTitle>
            <CardDescription>Simulated SMS & WhatsApp queue summary</CardDescription>
          </CardHeader>
          <CardContent className="flex-1 space-y-3 text-xs">
            <div className="grid grid-cols-3 gap-2 rounded-control border border-border bg-canvas p-3 text-center">
              <div>
                <p className="text-[11px] text-ink-secondary">Queued</p>
                <p className="mt-0.5 text-base font-semibold text-ink-primary tabular-nums">
                  {
                    notificationQueue.filter(
                      (n) => n.status === 'queued' || n.status === 'processing'
                    ).length
                  }
                </p>
              </div>
              <div>
                <p className="text-[11px] text-ink-secondary">Simulated</p>
                <p className="mt-0.5 text-base font-semibold text-[#116B49] tabular-nums">
                  {
                    notificationQueue.filter(
                      (n) => n.status === 'sent_simulated' || n.status === 'delivered_simulated'
                    ).length
                  }
                </p>
              </div>
              <div>
                <p className="text-[11px] text-ink-secondary">Failed</p>
                <p className="mt-0.5 text-base font-semibold text-status-danger tabular-nums">
                  {notificationQueue.filter((n) => n.status === 'failed').length}
                </p>
              </div>
            </div>

            <ul className="space-y-2">
              {notificationQueue.slice(0, 2).map((n) => (
                <li key={n.id} className="flex items-center justify-between gap-2">
                  <span className="truncate text-ink-primary">
                    {n.recipientName} · {n.channel}
                  </span>
                  <StatusBadge status={n.status} />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      {/* Phase 6 Reports, Reconciliation & Audit Summary */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader
            action={
              <button
                type="button"
                onClick={() => navigate(`${APP_ROUTES.REPORTS}?tab=reconciliation`)}
                className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline"
              >
                Open reports
                <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            }
          >
            <CardTitle>Reports & reconciliation</CardTitle>
            <CardDescription>
              Direct shortcuts and cross-ledger consistency health
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="flex items-center justify-between rounded-control border border-border bg-canvas px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <ShieldCheck
                  className={cn(
                    'h-4 w-4 shrink-0',
                    reconciliation.summary.failedCount > 0 ||
                      reconciliation.summary.warningCount > 0
                      ? 'text-[#8F6210]'
                      : 'text-[#116B49]'
                  )}
                  strokeWidth={1.5}
                />
                <div>
                  <p className="font-medium text-ink-primary">
                    Reconciliation checks: {reconciliation.summary.passedCount}/
                    {reconciliation.summary.totalChecks} passed
                  </p>
                  <p className="text-[11px] text-ink-secondary">
                    {reconciliation.summary.warningCount} warning(s) ·{' '}
                    {reconciliation.summary.failedCount} failed
                  </p>
                </div>
              </div>
              <StatusBadge
                status={
                  reconciliation.summary.failedCount > 0
                    ? 'failed'
                    : reconciliation.summary.warningCount > 0
                      ? 'pending'
                      : 'active'
                }
                label={
                  reconciliation.summary.failedCount > 0
                    ? 'Action needed'
                    : reconciliation.summary.warningCount > 0
                      ? 'Warnings'
                      : 'Healthy'
                }
              />
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {[
                { label: 'Collection report', tab: 'collection' },
                { label: 'Member statements', tab: 'member' },
                { label: 'Group reports', tab: 'group' },
              ].map((item) => (
                <button
                  key={item.tab}
                  type="button"
                  onClick={() => navigate(`${APP_ROUTES.REPORTS}?tab=${item.tab}`)}
                  className="flex items-center justify-between rounded-control border border-border bg-surface px-3 py-2 text-left font-medium text-ink-primary transition-colors hover:border-brand hover:bg-canvas"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <FileBarChart2 className="h-3.5 w-3.5 text-brand" strokeWidth={1.5} />
                    {item.label}
                  </span>
                </button>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader
            action={
              <button
                type="button"
                onClick={() => navigate(APP_ROUTES.AUDIT_LOGS)}
                className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline"
              >
                Audit logs ({auditLogs.length})
                <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            }
          >
            <CardTitle>Recent audit events</CardTitle>
            <CardDescription>
              Latest append-only state changes with before/after traceability
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <ul className="divide-y divide-border text-xs">
              {auditLogs.slice(0, 4).map((log) => (
                <li
                  key={log.id}
                  className="flex items-center justify-between gap-3 px-5 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink-primary">{log.action}</p>
                    <p className="mt-0.5 text-[11px] text-ink-secondary">
                      <span className="font-mono">{log.id}</span> · {log.entityType} ({log.entityId})
                      {' · '}
                      {log.actor}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-ink-secondary">
                    {formatDate(log.timestamp)}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      {/* Interactive Modals & Drawers */}
      <RecordPaymentModal
        open={paymentModalOpen}
        onClose={() => setPaymentModalOpen(false)}
        openObligations={openObligations}
        initialObligationId={paymentScheduleId}
        referenceDate={referenceDate}
        existingTransactions={transactions}
        onSubmitPayment={recordPayment}
        onViewReceipt={(txn) => setReceiptTransaction(txn)}
      />

      <SendReminderModal
        open={reminderModalOpen}
        onClose={() => setReminderModalOpen(false)}
        openSchedules={openSchedules}
        initialScheduleId={reminderScheduleId}
        onQueueReminder={queueMockReminder}
      />

      <TransactionDetailDrawer
        open={Boolean(activeTransaction)}
        onClose={() => setActiveTransactionId(null)}
        transaction={activeTransaction}
        transactions={transactions}
        allocations={allocations}
        obligations={allObligations}
        auditLogs={auditLogs}
        onRecordFollowUp={(scheduleId) => openRecordPaymentFor(scheduleId)}
        onOpenReceipt={(txn) => setReceiptTransaction(txn)}
        onOpenReversal={(txn) => setReversalTransaction(txn)}
      />

      <ReceiptModal
        open={Boolean(receiptTransaction)}
        onClose={() => setReceiptTransaction(null)}
        transaction={receiptTransaction}
        allocations={allocations}
        obligations={allObligations}
        isReversed={receiptTransaction ? isReversed(receiptTransaction.id) : false}
      />

      <ReversePaymentModal
        open={Boolean(reversalTransaction)}
        onClose={() => setReversalTransaction(null)}
        transaction={reversalTransaction}
        allocations={allocations}
        obligations={allObligations}
        onConfirmReversal={reverseTransaction}
      />

      <PayoutPreviewDrawer
        open={payoutDrawerOpen}
        onClose={() => setPayoutDrawerOpen(false)}
        payouts={payouts}
      />
    </div>
  );
}
