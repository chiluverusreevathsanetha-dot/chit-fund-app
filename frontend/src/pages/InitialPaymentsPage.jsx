import { useMemo, useState } from 'react';
import {
  Eye,
  MoreHorizontal,
  Plus,
  Search,
  ShieldCheck,
  WalletCards,
} from 'lucide-react';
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
  Select,
  StatusBadge,
  useToast,
} from '../components/ui';
import { RecordPaymentModal } from '../components/collections/RecordPaymentModal';
import { ReceiptModal } from '../components/collections/ReceiptModal';
import { ReversePaymentModal } from '../components/collections/ReversePaymentModal';
import { TransactionDetailDrawer } from '../components/collections/TransactionDetailDrawer';
import { InstallmentDetailDrawer } from '../components/collections/InstallmentDetailDrawer';
import { useDashboardData } from '../data/DashboardContext';
import {
  ACCOUNTING_TREATMENT_LABELS,
  INITIAL_PAYMENT_DUE_LABELS,
  INITIAL_PAYMENT_MODE_LABELS,
} from '../domain/memberGroupValidation';
import { fromPaise, toPaise } from '../domain/financialLedger';
import { formatCurrency, formatDate } from '../utils/formatters';

export function InitialPaymentsPage() {
  const { addToast } = useToast();
  const {
    allocations,
    allObligations,
    generateInitialObligationsForGroup,
    groups,
    initialObligations,
    isReversed,
    openObligations,
    recordPayment,
    referenceDate,
    reverseTransaction,
    transactions,
  } = useDashboardData();

  const [groupFilter, setGroupFilter] = useState('all');
  const [treatmentFilter, setTreatmentFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentObligationId, setPaymentObligationId] = useState('');
  const [activeObligationId, setActiveObligationId] = useState(null);
  const [activeTransactionId, setActiveTransactionId] = useState(null);
  const [receiptTransaction, setReceiptTransaction] = useState(null);
  const [reversalTransaction, setReversalTransaction] = useState(null);

  const filteredObligations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return initialObligations.filter((ob) => {
      if (groupFilter !== 'all' && ob.groupId !== groupFilter) return false;
      if (treatmentFilter !== 'all' && ob.accountingTreatment !== treatmentFilter) return false;
      if (q) {
        const hay = `${ob.id} ${ob.memberId} ${ob.memberName} ${ob.groupName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [groupFilter, initialObligations, searchQuery, treatmentFilter]);

  const stats = useMemo(() => {
    const expectedPaise = filteredObligations.reduce((s, o) => s + toPaise(o.expectedAmount), 0);
    const collectedPaise = filteredObligations.reduce((s, o) => s + toPaise(o.allocatedAmount), 0);
    const remainingPaise = filteredObligations.reduce((s, o) => s + toPaise(o.remainingBalance), 0);
    const configuredGroups = groups.filter(
      (g) => g.initialPaymentConfig && g.initialPaymentConfig.mode !== 'none'
    ).length;

    return {
      expected: fromPaise(expectedPaise),
      collected: fromPaise(collectedPaise),
      remaining: fromPaise(remainingPaise),
      configuredGroups,
    };
  }, [filteredObligations, groups]);

  const activeObligation = useMemo(
    () => initialObligations.find((o) => o.id === activeObligationId) || null,
    [activeObligationId, initialObligations]
  );

  const activeTransaction = useMemo(
    () => transactions.find((t) => t.id === activeTransactionId) || null,
    [activeTransactionId, transactions]
  );

  function handleGenerateForGroup(group) {
    const res = generateInitialObligationsForGroup({ groupId: group.id });
    addToast({
      title:
        res.toCreate.length > 0
          ? `Generated ${res.toCreate.length} initial obligation(s)`
          : 'No new initial obligations needed',
      description:
        res.toCreate.length > 0
          ? `${group.name} · ${ACCOUNTING_TREATMENT_LABELS[group.initialPaymentConfig.accountingTreatment]}`
          : `${group.name} already has obligations for all active enrolled members.`,
      variant: res.toCreate.length > 0 ? 'success' : 'info',
    });
  }

  function openPaymentFor(obligationId = '') {
    setPaymentObligationId(obligationId);
    setPaymentModalOpen(true);
  }

  const columns = [
    {
      key: 'id',
      header: 'Obligation ID',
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
      header: 'Group & treatment',
      render: (row) => (
        <div>
          <p className="whitespace-nowrap text-ink-primary">
            {row.groupName}{' '}
            <span className="text-xs text-ink-secondary capitalize">({row.mode})</span>
          </p>
          <p className="text-xs text-ink-secondary">
            {ACCOUNTING_TREATMENT_LABELS[row.accountingTreatment] || row.accountingTreatment}
          </p>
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
          className={
            row.allocatedAmount > 0
              ? 'font-medium text-[#116B49] tabular-nums'
              : 'text-ink-secondary tabular-nums'
          }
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
            label: 'View obligation details',
            icon: Eye,
            onClick: () => setActiveObligationId(row.id),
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
            widthClass="w-52"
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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink-primary">
            Initial payments
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Manage refundable deposits, adjustable credits, onboarding charges, and first-cycle
            initial obligations separately from monthly installments
          </p>
        </div>

        <Button
          variant="primary"
          leftIcon={Plus}
          onClick={() => openPaymentFor(filteredObligations.find((o) => o.remainingBalance > 0)?.id || '')}
        >
          Record initial payment
        </Button>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Initial expected"
          value={formatCurrency(stats.expected)}
          comparison={`${filteredObligations.length} initial obligation(s)`}
          tone="neutral"
        />
        <MetricCard
          label="Initial collected"
          value={formatCurrency(stats.collected)}
          comparison="Tracked via PaymentAllocation"
          tone="success"
        />
        <MetricCard
          label="Initial remaining"
          value={formatCurrency(stats.remaining)}
          comparison="Open initial obligations"
          tone={stats.remaining > 0 ? 'warning' : 'success'}
        />
        <MetricCard
          label="Groups with policy"
          value={`${stats.configuredGroups} / ${groups.length}`}
          comparison="Optional or mandatory upfront"
          tone="neutral"
        />
      </div>

      {/* Anti-double-counting notice + Group Policies */}
      <Card>
        <CardHeader>
          <CardTitle>Group initial payment policies</CardTitle>
          <CardDescription>
            Each group preserves its configured accounting treatment without double-counting Cycle 1
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-control border border-[#CBEAD9] bg-status-success-bg px-3.5 py-2.5 text-xs text-[#116B49]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
            <p className="leading-4">
              Anti-double-counting invariant: Initial payment obligations are tracked separately
              from monthly InstallmentSchedule rows. When treatment is{' '}
              <strong>Included in first installment</strong>, Cycle 1 monthly schedule generation
              automatically deducts the initial payment amount.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {groups.map((grp) => {
              const cfg = grp.initialPaymentConfig || { mode: 'none' };
              const hasPolicy = cfg.mode !== 'none' && Number(cfg.amount) > 0;
              return (
                <div
                  key={grp.id}
                  className="flex flex-col justify-between gap-3 rounded-card border border-border bg-canvas p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-ink-primary">{grp.name}</p>
                      <p className="mt-0.5 text-xs text-ink-secondary">
                        {INITIAL_PAYMENT_MODE_LABELS[cfg.mode] || cfg.mode}
                      </p>
                    </div>
                    <span className="font-semibold text-ink-primary tabular-nums">
                      {hasPolicy ? formatCurrency(cfg.amount) : '—'}
                    </span>
                  </div>

                  {hasPolicy ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs">
                      <div className="text-ink-secondary">
                        <p>{ACCOUNTING_TREATMENT_LABELS[cfg.accountingTreatment]}</p>
                        <p className="text-[11px]">{INITIAL_PAYMENT_DUE_LABELS[cfg.dueDateRule]}</p>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => handleGenerateForGroup(grp)}
                      >
                        Generate obligations
                      </Button>
                    </div>
                  ) : (
                    <p className="border-t border-border pt-3 text-xs text-ink-secondary">
                      No initial payment configured for this group.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Initial Payment Obligations Table */}
      <Card>
        <CardHeader
          action={
            <span className="font-mono text-xs text-ink-secondary tabular-nums">
              {filteredObligations.length} obligations
            </span>
          }
        >
          <CardTitle>Initial payment obligations</CardTitle>
          <CardDescription>
            Separate ledger obligations preserving each group&apos;s accounting treatment
          </CardDescription>
        </CardHeader>

        <div className="flex flex-col gap-3 border-b border-border bg-[#FAFBFD] px-5 py-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-secondary"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <input
              id="initial-payments-search"
              name="initialPaymentsSearch"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search member, group, or INIT ID"
              aria-label="Search initial payment obligations"
              className="h-9 w-full rounded-control border border-border bg-surface pl-9 pr-3 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:flex lg:items-center">
            <Select
              aria-label="Filter by group"
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              options={[
                { value: 'all', label: 'All groups' },
                ...groups.map((g) => ({ value: g.id, label: g.name })),
              ]}
              className="lg:w-44"
            />

            <Select
              aria-label="Filter by accounting treatment"
              value={treatmentFilter}
              onChange={(e) => setTreatmentFilter(e.target.value)}
              options={[
                { value: 'all', label: 'All treatments' },
                ...Object.entries(ACCOUNTING_TREATMENT_LABELS).map(([val, label]) => ({
                  value: val,
                  label,
                })),
              ]}
              className="lg:w-56"
            />
          </div>
        </div>

        {filteredObligations.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={WalletCards}
              title="No initial payment obligations"
              description="Generate obligations from a configured group policy above or adjust your filters."
            />
          </div>
        ) : (
          <DataTable
            columns={columns}
            data={filteredObligations}
            onRowClick={(row) => setActiveObligationId(row.id)}
          />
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

      <InstallmentDetailDrawer
        open={Boolean(activeObligation)}
        onClose={() => setActiveObligationId(null)}
        obligation={activeObligation}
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
