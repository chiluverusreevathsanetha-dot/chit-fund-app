import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  CalendarClock,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Eye,
  MoreHorizontal,
  Plus,
  Printer,
  RotateCcw,
  Search,
} from 'lucide-react';
import {
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTable,
  Dropdown,
  EmptyState,
  MetricCard,
  Select,
  StatusBadge,
} from '../components/ui';
import { RecordPaymentModal } from '../components/collections/RecordPaymentModal';
import { ReceiptModal } from '../components/collections/ReceiptModal';
import { ReversePaymentModal } from '../components/collections/ReversePaymentModal';
import { TransactionDetailDrawer } from '../components/collections/TransactionDetailDrawer';
import { InstallmentDetailDrawer } from '../components/collections/InstallmentDetailDrawer';
import { GenerateSchedulesModal } from '../components/collections/GenerateSchedulesModal';
import { useDashboardData } from '../data/DashboardContext';
import { fromPaise, toPaise } from '../domain/financialLedger';
import { cn, formatCurrency, formatDate, formatMonthYear } from '../utils/formatters';

const PAGE_SIZE = 10;

const STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'partial', label: 'Partial' },
  { value: 'pending', label: 'Pending' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'paid', label: 'Paid' },
];

const SORT_OPTIONS = [
  { value: 'due_asc', label: 'Due date (Earliest)' },
  { value: 'remaining_desc', label: 'Remaining (High–Low)' },
  { value: 'member_asc', label: 'Member (A–Z)' },
  { value: 'cycle_asc', label: 'Cycle number' },
];

export function CollectionsPage() {
  const {
    allocations,
    allObligations,
    applyFutureScheduleChanges,
    enrollments,
    generateSchedulesForGroup,
    groups,
    isReversed,
    members,
    openObligations,
    recordPayment,
    referenceDate,
    reverseTransaction,
    schedules,
    transactions,
  } = useDashboardData();

  const [activeTab, setActiveTab] = useState('schedules'); // 'schedules' | 'transactions'
  const [periodFilter, setPeriodFilter] = useState('2026-12');
  const [groupFilter, setGroupFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('due_asc');
  const [page, setPage] = useState(1);

  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentObligationId, setPaymentObligationId] = useState('');
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [activeScheduleId, setActiveScheduleId] = useState(null);
  const [activeTransactionId, setActiveTransactionId] = useState(null);
  const [receiptTransaction, setReceiptTransaction] = useState(null);
  const [reversalTransaction, setReversalTransaction] = useState(null);

  useEffect(() => {
    setPage(1);
  }, [activeTab, periodFilter, groupFilter, statusFilter, searchQuery, sortBy]);

  const periodOptions = useMemo(() => {
    const months = Array.from(
      new Set(schedules.map((s) => String(s.dueDate || '').slice(0, 7)).filter(Boolean))
    ).sort();
    return [
      { value: 'all', label: 'All periods' },
      ...months.map((m) => ({ value: m, label: formatMonthYear(m) })),
    ];
  }, [schedules]);

  const filteredSchedules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const list = schedules.filter((sch) => {
      if (periodFilter !== 'all' && !String(sch.dueDate || '').startsWith(periodFilter)) {
        return false;
      }
      if (groupFilter !== 'all' && sch.groupId !== groupFilter) {
        return false;
      }
      if (statusFilter !== 'all' && sch.status !== statusFilter) {
        return false;
      }
      if (q) {
        const hay = `${sch.id} ${sch.memberId} ${sch.memberName} ${sch.groupName} cycle ${sch.cycleNumber}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'due_asc') return a.dueDate.localeCompare(b.dueDate);
      if (sortBy === 'remaining_desc') return b.remainingBalance - a.remainingBalance;
      if (sortBy === 'member_asc') return a.memberName.localeCompare(b.memberName);
      if (sortBy === 'cycle_asc') return a.cycleNumber - b.cycleNumber;
      return 0;
    });
  }, [groupFilter, periodFilter, schedules, searchQuery, sortBy, statusFilter]);

  const collectionStats = useMemo(() => {
    const expectedPaise = filteredSchedules.reduce((s, r) => s + toPaise(r.expectedAmount), 0);
    const collectedPaise = filteredSchedules.reduce((s, r) => s + toPaise(r.allocatedAmount), 0);
    const remainingPaise = filteredSchedules.reduce((s, r) => s + toPaise(r.remainingBalance), 0);
    const overduePaise = filteredSchedules
      .filter((r) => r.status === 'overdue')
      .reduce((s, r) => s + toPaise(r.remainingBalance), 0);

    const paidCount = filteredSchedules.filter((r) => r.status === 'paid').length;
    const partialCount = filteredSchedules.filter((r) => r.status === 'partial').length;
    const overdueCount = filteredSchedules.filter((r) => r.status === 'overdue').length;
    const recoveryPct =
      expectedPaise > 0 ? ((collectedPaise / expectedPaise) * 100).toFixed(1) : '0.0';

    return {
      expected: fromPaise(expectedPaise),
      collected: fromPaise(collectedPaise),
      outstanding: fromPaise(remainingPaise),
      overdue: fromPaise(overduePaise),
      paidCount,
      partialCount,
      overdueCount,
      recoveryPct,
      totalCount: filteredSchedules.length,
    };
  }, [filteredSchedules]);

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((txn) => {
      if (groupFilter !== 'all' && txn.groupId !== groupFilter) return false;
      if (q) {
        const hay = `${txn.id} ${txn.receiptNumber} ${txn.memberId} ${txn.memberName} ${txn.groupName} ${txn.referenceNumber}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [groupFilter, searchQuery, transactions]);

  const activeList = activeTab === 'schedules' ? filteredSchedules : filteredTransactions;
  const totalPages = Math.max(1, Math.ceil(activeList.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return activeList.slice(start, start + PAGE_SIZE);
  }, [activeList, safePage]);

  const activeSchedule = useMemo(
    () => schedules.find((s) => s.id === activeScheduleId) || null,
    [activeScheduleId, schedules]
  );

  const activeTransaction = useMemo(
    () => transactions.find((t) => t.id === activeTransactionId) || null,
    [activeTransactionId, transactions]
  );

  function openPaymentFor(obligationId = '') {
    setPaymentObligationId(obligationId);
    setPaymentModalOpen(true);
  }

  function resetFilters() {
    setPeriodFilter('all');
    setGroupFilter('all');
    setStatusFilter('all');
    setSearchQuery('');
  }

  const scheduleColumns = [
    {
      key: 'id',
      header: 'Installment ID',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <span className="font-mono text-xs font-medium text-ink-primary">{row.id}</span>
      ),
    },
    {
      key: 'memberName',
      header: 'Member',
      render: (row) => (
        <div>
          <p className="whitespace-nowrap font-medium text-ink-primary">{row.memberName}</p>
          <p className="font-mono text-xs text-ink-secondary">{row.memberId}</p>
        </div>
      ),
    },
    {
      key: 'groupName',
      header: 'Chit group',
      render: (row) => (
        <div>
          <p className="whitespace-nowrap text-ink-primary">{row.groupName}</p>
          <p className="text-xs text-ink-secondary tabular-nums">Cycle {row.cycleNumber}</p>
        </div>
      ),
    },
    {
      key: 'dueDate',
      header: 'Due date',
      cellClassName: 'whitespace-nowrap',
      render: (row) => <span className="text-ink-secondary">{formatDate(row.dueDate)}</span>,
    },
    {
      key: 'expectedAmount',
      header: 'Expected',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <span className="text-ink-primary tabular-nums">{formatCurrency(row.expectedAmount)}</span>
      ),
    },
    {
      key: 'allocatedAmount',
      header: 'Paid',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <span
          className={cn(
            'tabular-nums',
            row.allocatedAmount > 0 ? 'font-medium text-[#116B49]' : 'text-ink-secondary'
          )}
        >
          {formatCurrency(row.allocatedAmount)}
        </span>
      ),
    },
    {
      key: 'remainingBalance',
      header: 'Remaining',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <span className="font-semibold text-ink-primary tabular-nums">
          {formatCurrency(row.remainingBalance)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      cellClassName: 'whitespace-nowrap',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (row) => {
        const items = [
          {
            key: 'details',
            label: 'View installment details',
            icon: Eye,
            onClick: () => setActiveScheduleId(row.id),
          },
        ];
        if (row.remainingBalance > 0) {
          items.unshift({
            key: 'pay',
            label: `Record payment (${formatCurrency(row.remainingBalance)})`,
            icon: Plus,
            onClick: () => openPaymentFor(row.id),
          });
        }
        return (
          <Dropdown
            align="right"
            widthClass="w-56"
            trigger={
              <button
                type="button"
                aria-label={`Actions for ${row.id}`}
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

  const transactionColumns = [
    {
      key: 'receiptNumber',
      header: 'Receipt',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-medium text-ink-primary">{row.receiptNumber}</p>
          <p className="font-mono text-[11px] text-ink-secondary">{row.id}</p>
        </div>
      ),
    },
    {
      key: 'memberName',
      header: 'Member & group',
      render: (row) => (
        <div>
          <p className="whitespace-nowrap font-medium text-ink-primary">{row.memberName}</p>
          <p className="whitespace-nowrap text-xs text-ink-secondary">{row.groupName}</p>
        </div>
      ),
    },
    {
      key: 'paymentDate',
      header: 'Date',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <span className="text-ink-secondary">
          {formatDate(row.paymentDate || row.receivedAt)}
        </span>
      ),
    },
    {
      key: 'paymentMethod',
      header: 'Method & ref',
      render: (row) => (
        <div>
          <p className="text-xs font-medium text-ink-primary">{row.paymentMethod}</p>
          <p className="font-mono text-[11px] text-ink-secondary">{row.referenceNumber}</p>
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <span
          className={cn(
            'font-semibold tabular-nums',
            row.transactionType === 'reversal' ? 'text-status-danger' : 'text-ink-primary'
          )}
        >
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
          status={
            row.transactionType === 'reversal' || isReversed(row.id) ? 'reversed' : row.status
          }
        />
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (row) => {
        const reversed = isReversed(row.id);
        const items = [
          {
            key: 'inspect',
            label: 'View ledger details',
            icon: Eye,
            onClick: () => setActiveTransactionId(row.id),
          },
        ];
        if (row.transactionType === 'receipt') {
          items.push({
            key: 'receipt',
            label: 'View printable receipt',
            icon: Printer,
            onClick: () => setReceiptTransaction(row),
          });
        }
        if (row.transactionType === 'receipt' && !reversed) {
          items.push({ type: 'divider' });
          items.push({
            key: 'reverse',
            label: 'Reverse payment',
            icon: RotateCcw,
            variant: 'danger',
            onClick: () => setReversalTransaction(row),
          });
        }

        return (
          <Dropdown
            align="right"
            widthClass="w-52"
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
      {/* Header & Primary Actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink-primary">
            Monthly collections
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Track scheduled installments, allocate full or partial receipts, and maintain immutable
            payment history
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="secondary"
            leftIcon={CalendarPlus}
            onClick={() => setScheduleModalOpen(true)}
          >
            Manage schedules
          </Button>
          <Button variant="primary" leftIcon={Plus} onClick={() => openPaymentFor('')}>
            Record payment
          </Button>
        </div>
      </div>

      {/* Four Financial Metric Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Expected collections"
          value={formatCurrency(collectionStats.expected)}
          comparison={`${collectionStats.totalCount} scheduled installment(s)`}
          tone="neutral"
        />
        <MetricCard
          label="Amount collected"
          value={formatCurrency(collectionStats.collected)}
          comparison={`${collectionStats.recoveryPct}% recovery rate`}
          tone="success"
        />
        <MetricCard
          label="Outstanding & overdue"
          value={formatCurrency(collectionStats.outstanding)}
          comparison={`${formatCurrency(collectionStats.overdue)} overdue (${
            collectionStats.overdueCount
          })`}
          tone={collectionStats.overdueCount > 0 ? 'danger' : 'warning'}
        />
        <MetricCard
          label="Installment status"
          value={`${collectionStats.paidCount} paid`}
          comparison={`${collectionStats.partialCount} partially paid`}
          tone="neutral"
        />
      </div>

      {/* Main Ledger Card */}
      <Card>
        <CardHeader
          action={
            <div className="inline-flex rounded-control border border-border bg-canvas p-0.5">
              {[
                { id: 'schedules', label: `Installments (${filteredSchedules.length})` },
                { id: 'transactions', label: `Payments & reversals (${filteredTransactions.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={cn(
                    'rounded-[6px] px-3 py-1 text-xs font-medium transition-colors',
                    activeTab === t.id
                      ? 'bg-surface text-ink-primary shadow-card'
                      : 'text-ink-secondary hover:text-ink-primary'
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
          }
        >
          <CardTitle>
            {activeTab === 'schedules' ? 'Installment schedules' : 'Payment transactions & reversals'}
          </CardTitle>
          <CardDescription>
            {activeTab === 'schedules'
              ? 'Status and remaining balances are derived strictly from valid payment allocations'
              : 'Append-only ledger of payment receipts and compensating reversal entries'}
          </CardDescription>
        </CardHeader>

        {/* Filters */}
        <div className="flex flex-col gap-3 border-b border-border bg-[#FAFBFD] px-5 py-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-secondary"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <input
              id="collections-search"
              name="collectionsSearch"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                activeTab === 'schedules'
                  ? 'Search member, group, or ID'
                  : 'Search receipt, member, or ref'
              }
              aria-label="Search collections"
              className="h-9 w-full rounded-control border border-border bg-surface pl-9 pr-3 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center">
            {activeTab === 'schedules' ? (
              <Select
                aria-label="Filter by month and year"
                value={periodFilter}
                onChange={(e) => setPeriodFilter(e.target.value)}
                options={periodOptions}
                className="lg:w-36"
              />
            ) : null}

            <Select
              aria-label="Filter by chit group"
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              options={[
                { value: 'all', label: 'All groups' },
                ...groups.map((g) => ({ value: g.id, label: g.name })),
              ]}
              className="lg:w-44"
            />

            {activeTab === 'schedules' ? (
              <>
                <Select
                  aria-label="Filter by installment status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  options={STATUS_FILTER_OPTIONS}
                  className="lg:w-36"
                />

                <div className="flex w-full items-center gap-1.5 lg:w-auto">
                  <ArrowUpDown
                    className="hidden h-4 w-4 shrink-0 text-ink-secondary lg:block"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <Select
                    aria-label="Sort installments"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    options={SORT_OPTIONS}
                    containerClassName="w-full lg:w-44"
                  />
                </div>
              </>
            ) : null}
          </div>
        </div>

        {activeList.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={CalendarClock}
              title={
                activeTab === 'schedules'
                  ? 'No matching installment schedules'
                  : 'No matching transactions'
              }
              description="Try changing your period, group, or status filters, or generate new schedules."
              action={
                <Button variant="secondary" onClick={resetFilters}>
                  Reset filters
                </Button>
              }
            />
          </div>
        ) : (
          <>
            <DataTable
              columns={activeTab === 'schedules' ? scheduleColumns : transactionColumns}
              data={paginatedRows}
              onRowClick={(row) =>
                activeTab === 'schedules'
                  ? setActiveScheduleId(row.id)
                  : setActiveTransactionId(row.id)
              }
            />

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3 text-xs text-ink-secondary">
              <span className="tabular-nums">
                Showing {(safePage - 1) * PAGE_SIZE + 1}–
                {Math.min(safePage * PAGE_SIZE, activeList.length)} of {activeList.length}{' '}
                {activeTab === 'schedules'
                  ? activeList.length === 1
                    ? 'installment'
                    : 'installments'
                  : activeList.length === 1
                  ? 'transaction'
                  : 'transactions'}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={ChevronLeft}
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <span className="px-1 font-mono text-xs text-ink-primary tabular-nums">
                  {safePage} / {totalPages}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  rightIcon={ChevronRight}
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>

      {/* Modals & Drawers */}
      <RecordPaymentModal
        open={paymentModalOpen}
        onClose={() => setPaymentModalOpen(false)}
        openObligations={openObligations}
        initialObligationId={paymentObligationId}
        referenceDate={referenceDate}
        existingTransactions={transactions}
        onSubmitPayment={recordPayment}
        onViewReceipt={(txn) => setReceiptTransaction(txn)}
      />

      <GenerateSchedulesModal
        open={scheduleModalOpen}
        onClose={() => setScheduleModalOpen(false)}
        groups={groups}
        enrollments={enrollments}
        members={members}
        existingSchedules={schedules}
        allocations={allocations}
        referenceDate={referenceDate}
        onGenerateSchedules={generateSchedulesForGroup}
        onApplyFutureUpdates={applyFutureScheduleChanges}
      />

      <InstallmentDetailDrawer
        open={Boolean(activeSchedule)}
        onClose={() => setActiveScheduleId(null)}
        obligation={activeSchedule}
        allocations={allocations}
        transactions={transactions}
        onRecordPayment={(obId) => openPaymentFor(obId)}
        onInspectTransaction={(txn) => setActiveTransactionId(txn.id)}
      />

      <TransactionDetailDrawer
        open={Boolean(activeTransaction)}
        onClose={() => setActiveTransactionId(null)}
        transaction={activeTransaction}
        transactions={transactions}
        allocations={allocations}
        obligations={allObligations}
        onRecordFollowUp={(obId) => openPaymentFor(obId)}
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
    </div>
  );
}
