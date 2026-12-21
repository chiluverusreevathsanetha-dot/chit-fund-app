import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Eye,
  Info,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Search,
  Send,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTable,
  Drawer,
  Dropdown,
  EmptyState,
  Input,
  MetricCard,
  Modal,
  Select,
  StatusBadge,
  useToast,
} from '../components/ui';
import { useDashboardData } from '../data/DashboardContext';
import { PAYOUT_METHODS } from '../domain/auctionDividendEngine';
import { fromPaise, toPaise } from '../domain/financialLedger';
import { formatCurrency, formatDate } from '../utils/formatters';

const STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'disbursed', label: 'Disbursed' },
  { value: 'failed', label: 'Failed' },
];

export function PayoutsPage() {
  const { addToast } = useToast();
  const {
    approvePayout,
    auctions,
    disbursePayout,
    failPayout,
    friendshipRecipients,
    generatePayout,
    groups,
    payouts,
    referenceDate,
    retryPayout,
  } = useDashboardData();

  const [searchQuery, setSearchQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');

  const [activePayoutId, setActivePayoutId] = useState(null);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [selectedSourceKey, setSelectedSourceKey] = useState('');
  const [disburseTarget, setDisburseTarget] = useState(null);
  const [failTarget, setFailTarget] = useState(null);

  // Disbursement form state
  const [payMethod, setPayMethod] = useState('Bank transfer');
  const [payRef, setPayRef] = useState('');
  const [payDate, setPayDate] = useState(referenceDate);
  const [payNotes, setPayNotes] = useState('');
  const [modalError, setModalError] = useState('');

  // Fail form state
  const [failReason, setFailReason] = useState('');

  const availableSources = useMemo(() => {
    const activeKeys = new Set(
      payouts.filter((p) => p.status !== 'failed').map((p) => `${p.groupId}::${p.cycleNumber}`)
    );
    const list = [];

    auctions
      .filter((a) => a.status === 'completed' && !activeKeys.has(`${a.groupId}::${a.cycleNumber}`))
      .forEach((a) => {
        list.push({
          key: `auction::${a.id}`,
          sourceType: 'auction',
          sourceId: a.id,
          label: `Auction ${a.id} · ${a.groupName} Cycle ${a.cycleNumber} (${a.winnerName})`,
          dueDate: a.auctionDate,
        });
      });

    friendshipRecipients
      .filter((r) => !activeKeys.has(`${r.groupId}::${r.cycleNumber}`))
      .forEach((r) => {
        list.push({
          key: `friendship::${r.id}`,
          sourceType: 'friendship',
          sourceId: r.id,
          label: `Friendship ${r.id} · ${r.groupName} Cycle ${r.cycleNumber} (${r.recipientName})`,
          dueDate: r.scheduledDate,
        });
      });

    return list;
  }, [auctions, friendshipRecipients, payouts]);

  const filteredPayouts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return payouts.filter((p) => {
      if (groupFilter !== 'all' && p.groupId !== groupFilter) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (sourceFilter !== 'all' && p.sourceType !== sourceFilter) return false;
      if (q) {
        const hay = `${p.id} ${p.recipientName} ${p.groupName} ${p.referenceNumber || ''} cycle ${p.cycleNumber}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [groupFilter, payouts, searchQuery, sourceFilter, statusFilter]);

  const stats = useMemo(() => {
    const pending = payouts.filter((p) => p.status === 'pending');
    const approved = payouts.filter((p) => p.status === 'approved');
    const disbursed = payouts.filter((p) => p.status === 'disbursed');
    const failed = payouts.filter((p) => p.status === 'failed');

    const sumPaise = (arr) =>
      fromPaise(arr.reduce((s, p) => s + toPaise(p.netPayableAmount ?? p.amount), 0));

    return {
      pendingCount: pending.length,
      pendingAmount: sumPaise(pending),
      approvedCount: approved.length,
      approvedAmount: sumPaise(approved),
      disbursedCount: disbursed.length,
      disbursedAmount: sumPaise(disbursed),
      failedCount: failed.length,
      failedAmount: sumPaise(failed),
    };
  }, [payouts]);

  const activePayout = useMemo(
    () => payouts.find((p) => p.id === activePayoutId) || null,
    [activePayoutId, payouts]
  );

  function openDisburseModal(payout) {
    setDisburseTarget(payout);
    setPayMethod('Bank transfer');
    setPayRef('');
    setPayDate(referenceDate);
    setPayNotes('');
    setModalError('');
  }

  function openFailModal(payout) {
    setFailTarget(payout);
    setFailReason('');
    setModalError('');
  }

  function handleApprove(payout) {
    try {
      const updated = approvePayout(payout.id);
      addToast({
        title: `Payout approved (${updated.id})`,
        description: `${updated.recipientName} · ${formatCurrency(
          updated.netPayableAmount
        )} ready for disbursement confirmation.`,
        variant: 'info',
      });
    } catch (err) {
      addToast({ title: 'Approval failed', description: err.message, variant: 'danger' });
    }
  }

  function handleRetry(payout) {
    try {
      const updated = retryPayout(payout.id);
      addToast({
        title: `Payout re-queued (${updated.id})`,
        description: `${updated.recipientName} returned to Pending status for re-approval.`,
        variant: 'info',
      });
    } catch (err) {
      addToast({ title: 'Retry failed', description: err.message, variant: 'danger' });
    }
  }

  function handleSubmitGenerate(event) {
    event.preventDefault();
    const chosen = availableSources.find((s) => s.key === selectedSourceKey) || availableSources[0];
    if (!chosen) return;
    try {
      const created = generatePayout({
        sourceType: chosen.sourceType,
        sourceId: chosen.sourceId,
        dueDate: chosen.dueDate,
      });
      addToast({
        title: `Payout generated (${created.id})`,
        description: `${created.recipientName} · ${formatCurrency(
          created.netPayableAmount
        )} (Pending)`,
        variant: 'success',
      });
      setGenerateOpen(false);
    } catch (err) {
      setModalError(err.message);
    }
  }

  function handleSubmitDisburse(event) {
    event.preventDefault();
    if (!disburseTarget) return;
    setModalError('');
    try {
      const updated = disbursePayout({
        payoutId: disburseTarget.id,
        paymentMethod: payMethod,
        referenceNumber: payRef,
        payoutDate: payDate,
        notes: payNotes,
      });
      addToast({
        title: `Disbursement confirmed (${updated.id})`,
        description: `${updated.recipientName} · ${formatCurrency(
          updated.netPayableAmount
        )} recorded via ${updated.paymentMethod}.`,
        variant: 'success',
      });
      setDisburseTarget(null);
    } catch (err) {
      setModalError(err.message);
    }
  }

  function handleSubmitFail(event) {
    event.preventDefault();
    if (!failTarget) return;
    setModalError('');
    try {
      const updated = failPayout({
        payoutId: failTarget.id,
        failureReason: failReason,
      });
      addToast({
        title: `Payout marked failed (${updated.id})`,
        description: `${updated.recipientName} · Failure reason preserved in history.`,
        variant: 'warning',
      });
      setFailTarget(null);
    } catch (err) {
      setModalError(err.message);
    }
  }

  const columns = [
    {
      key: 'id',
      header: 'Payout ID',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-medium text-ink-primary">{row.id}</p>
          <p className="font-mono text-[11px] text-ink-secondary">{row.sourceId || row.sourceType}</p>
        </div>
      ),
    },
    {
      key: 'groupName',
      header: 'Group & cycle',
      render: (row) => (
        <div>
          <p className="whitespace-nowrap font-medium text-ink-primary">{row.groupName}</p>
          <p className="text-xs text-ink-secondary tabular-nums">
            Cycle {row.cycleNumber} · {row.sourceType === 'friendship' ? 'Friendship' : 'Auction'}
          </p>
        </div>
      ),
    },
    {
      key: 'recipientName',
      header: 'Recipient / Winner',
      render: (row) => (
        <span className="whitespace-nowrap font-medium text-ink-primary">{row.recipientName}</span>
      ),
    },
    {
      key: 'grossAmount',
      header: 'Gross',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <span className="text-ink-secondary tabular-nums">
          {formatCurrency(row.grossAmount ?? row.amount)}
        </span>
      ),
    },
    {
      key: 'commissionAndDeductions',
      header: 'Discount / Ded.',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <span className="text-ink-secondary tabular-nums">
          {formatCurrency(row.commissionAndDeductions ?? 0)}
        </span>
      ),
    },
    {
      key: 'netPayableAmount',
      header: 'Net payable',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <span className="font-semibold text-ink-primary tabular-nums">
          {formatCurrency(row.netPayableAmount ?? row.amount)}
        </span>
      ),
    },
    {
      key: 'method',
      header: 'Method & date',
      render: (row) => (
        <div>
          <p className="text-xs text-ink-primary">{row.paymentMethod || 'Not disbursed'}</p>
          <p className="font-mono text-[11px] text-ink-secondary">
            {row.payoutDate ? formatDate(row.payoutDate) : `Due ${formatDate(row.dueDate)}`}
          </p>
        </div>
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
            label: 'View payout history',
            icon: Eye,
            onClick: () => setActivePayoutId(row.id),
          },
        ];

        if (row.status === 'pending') {
          items.unshift({
            key: 'approve',
            label: 'Approve payout',
            icon: Check,
            onClick: () => handleApprove(row),
          });
          items.push({ type: 'divider' });
          items.push({
            key: 'fail',
            label: 'Mark failed',
            icon: XCircle,
            variant: 'danger',
            onClick: () => openFailModal(row),
          });
        } else if (row.status === 'approved') {
          items.unshift({
            key: 'disburse',
            label: 'Confirm disbursement',
            icon: Send,
            onClick: () => openDisburseModal(row),
          });
          items.push({ type: 'divider' });
          items.push({
            key: 'fail',
            label: 'Mark failed',
            icon: XCircle,
            variant: 'danger',
            onClick: () => openFailModal(row),
          });
        } else if (row.status === 'failed') {
          items.unshift({
            key: 'retry',
            label: 'Retry failed payout',
            icon: RefreshCw,
            onClick: () => handleRetry(row),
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
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink-primary">Payouts</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Controlled approval and disbursement confirmation workflow for Auction winners and
            Friendship Chit recipients
          </p>
        </div>

        <Button
          variant="primary"
          leftIcon={Plus}
          disabled={availableSources.length === 0}
          onClick={() => {
            setSelectedSourceKey(availableSources[0]?.key || '');
            setModalError('');
            setGenerateOpen(true);
          }}
        >
          Generate payout ({availableSources.length})
        </Button>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Pending approval"
          value={formatCurrency(stats.pendingAmount)}
          comparison={`${stats.pendingCount} payout(s) pending`}
          tone={stats.pendingCount > 0 ? 'warning' : 'neutral'}
        />
        <MetricCard
          label="Approved awaiting release"
          value={formatCurrency(stats.approvedAmount)}
          comparison={`${stats.approvedCount} payout(s) approved`}
          tone="neutral"
        />
        <MetricCard
          label="Disbursed total"
          value={formatCurrency(stats.disbursedAmount)}
          comparison={`${stats.disbursedCount} confirmed disbursement(s)`}
          tone="success"
        />
        <MetricCard
          label="Failed payouts"
          value={formatCurrency(stats.failedAmount)}
          comparison={`${stats.failedCount} awaiting retry`}
          tone={stats.failedCount > 0 ? 'danger' : 'neutral'}
        />
      </div>

      <div className="flex items-start gap-2.5 rounded-control border border-[#D3E0FA] bg-brand-subtle px-4 py-3 text-xs text-[#2452BF]">
        <Info className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
        <p className="leading-4">
          Strict payout separation: Winner selection and payout approval never mark funds
          disbursed. Phase 5 records simulated payout confirmations locally without real bank
          transfers.
        </p>
      </div>

      <Card>
        <CardHeader
          action={
            <span className="font-mono text-xs text-ink-secondary tabular-nums">
              {filteredPayouts.length} payout(s)
            </span>
          }
        >
          <CardTitle>Payout register</CardTitle>
          <CardDescription>
            Click any row to inspect calculation breakdown, reference details, and attempt history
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
              id="payouts-search"
              name="payoutsSearch"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search recipient, group, or ref"
              aria-label="Search payouts"
              className="h-9 w-full rounded-control border border-border bg-surface pl-9 pr-3 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:flex lg:items-center">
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
              aria-label="Filter by source"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              options={[
                { value: 'all', label: 'All sources' },
                { value: 'auction', label: 'Auction Chits' },
                { value: 'friendship', label: 'Friendship Chits' },
              ]}
              className="lg:w-40"
            />
            <Select
              aria-label="Filter by payout status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              options={STATUS_FILTER_OPTIONS}
              className="lg:w-36"
            />
          </div>
        </div>

        {filteredPayouts.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={Wallet}
              title="No payouts match"
              description="Generate a payout from a completed auction or Friendship recipient, or reset filters."
            />
          </div>
        ) : (
          <DataTable
            columns={columns}
            data={filteredPayouts}
            onRowClick={(row) => setActivePayoutId(row.id)}
          />
        )}
      </Card>

      {/* Generate Payout Modal */}
      <Modal
        open={generateOpen}
        onClose={() => setGenerateOpen(false)}
        title="Generate payout record"
        description="Create a Pending payout from a completed Auction or Friendship Chit recipient."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setGenerateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="generate-payout-form" disabled={availableSources.length === 0}>
              Create Pending payout
            </Button>
          </>
        }
      >
        <form id="generate-payout-form" onSubmit={handleSubmitGenerate} className="space-y-4">
          {modalError ? (
            <div className="rounded-control border border-[#F6D0D0] bg-status-danger-bg px-3 py-2 text-xs font-medium text-[#B33939]">
              {modalError}
            </div>
          ) : null}
          <Select
            label="Completed auction or Friendship recipient"
            required
            value={selectedSourceKey}
            onChange={(e) => setSelectedSourceKey(e.target.value)}
            options={availableSources.map((s) => ({ value: s.key, label: s.label }))}
          />
        </form>
      </Modal>

      {/* Confirm Disbursement Modal */}
      <Modal
        open={Boolean(disburseTarget)}
        onClose={() => setDisburseTarget(null)}
        title={disburseTarget ? `Confirm disbursement · ${disburseTarget.id}` : ''}
        description={
          disburseTarget
            ? `${disburseTarget.recipientName} · ${formatCurrency(
                disburseTarget.netPayableAmount ?? disburseTarget.amount
              )}`
            : ''
        }
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDisburseTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" form="disburse-payout-form" leftIcon={Check}>
              Confirm simulated disbursement
            </Button>
          </>
        }
      >
        <form id="disburse-payout-form" onSubmit={handleSubmitDisburse} className="space-y-4">
          {modalError ? (
            <div className="rounded-control border border-[#F6D0D0] bg-status-danger-bg px-3 py-2 text-xs font-medium text-[#B33939]">
              {modalError}
            </div>
          ) : null}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label="Payment method"
              required
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value)}
              options={PAYOUT_METHODS.map((m) => ({ value: m, label: m }))}
            />
            <Input
              label="Disbursement date"
              required
              type="date"
              value={payDate}
              onChange={(e) => setPayDate(e.target.value)}
            />
          </div>
          <Input
            label="Payment reference"
            required={payMethod !== 'Cash'}
            value={payRef}
            onChange={(e) => setPayRef(e.target.value)}
            placeholder={
              payMethod === 'Cash'
                ? 'Optional cash voucher number'
                : 'Bank UTR / Cheque / UPI reference'
            }
          />
          <Input
            label="Notes (optional)"
            value={payNotes}
            onChange={(e) => setPayNotes(e.target.value)}
            placeholder="Confirmation remarks"
          />
        </form>
      </Modal>

      {/* Mark Failed Modal */}
      <Modal
        open={Boolean(failTarget)}
        onClose={() => setFailTarget(null)}
        title={failTarget ? `Mark payout failed · ${failTarget.id}` : ''}
        description="Failed payouts remain visible and can be retried without overwriting history."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setFailTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" form="fail-payout-form" variant="danger">
              Mark payout failed
            </Button>
          </>
        }
      >
        <form id="fail-payout-form" onSubmit={handleSubmitFail} className="space-y-4">
          {modalError ? (
            <div className="rounded-control border border-[#F6D0D0] bg-status-danger-bg px-3 py-2 text-xs font-medium text-[#B33939]">
              {modalError}
            </div>
          ) : null}
          <Input
            label="Failure reason"
            required
            value={failReason}
            onChange={(e) => setFailReason(e.target.value)}
            placeholder="e.g. Beneficiary account validation failed"
          />
        </form>
      </Modal>

      {/* Payout Detail Drawer */}
      <Drawer
        open={Boolean(activePayout)}
        onClose={() => setActivePayoutId(null)}
        title={activePayout ? `${activePayout.id} · ${activePayout.recipientName}` : ''}
        subtitle={
          activePayout
            ? `${activePayout.groupName} · Cycle ${activePayout.cycleNumber}`
            : ''
        }
        width="lg"
        footer={
          <>
            {activePayout?.status === 'pending' ? (
              <Button
                variant="primary"
                onClick={() => {
                  handleApprove(activePayout);
                }}
              >
                Approve payout
              </Button>
            ) : null}
            {activePayout?.status === 'approved' ? (
              <Button
                variant="primary"
                onClick={() => {
                  const target = activePayout;
                  setActivePayoutId(null);
                  openDisburseModal(target);
                }}
              >
                Confirm disbursement
              </Button>
            ) : null}
            {activePayout?.status === 'failed' ? (
              <Button variant="secondary" leftIcon={RefreshCw} onClick={() => handleRetry(activePayout)}>
                Retry failed payout
              </Button>
            ) : null}
            <Button variant="secondary" onClick={() => setActivePayoutId(null)}>
              Close
            </Button>
          </>
        }
      >
        {activePayout ? (
          <div className="space-y-5">
            <div className="flex items-center justify-between rounded-card border border-border bg-canvas p-4">
              <div>
                <p className="text-xs text-ink-secondary">Net payable amount</p>
                <p className="mt-0.5 text-2xl font-semibold text-ink-primary tabular-nums">
                  {formatCurrency(activePayout.netPayableAmount ?? activePayout.amount)}
                </p>
              </div>
              <StatusBadge status={activePayout.status} />
            </div>

            {activePayout.status === 'failed' && activePayout.failureReason ? (
              <div className="flex items-start gap-2 rounded-control border border-[#F6D0D0] bg-status-danger-bg px-3.5 py-2.5 text-xs text-[#B33939]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
                <span>Failure reason: {activePayout.failureReason}</span>
              </div>
            ) : null}

            <dl className="divide-y divide-border rounded-card border border-border bg-surface text-xs">
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-ink-secondary">Source record</dt>
                <dd className="font-mono text-ink-primary">
                  {activePayout.sourceId} ({activePayout.sourceType})
                </dd>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-ink-secondary">Gross amount</dt>
                <dd className="font-medium text-ink-primary tabular-nums">
                  {formatCurrency(activePayout.grossAmount ?? activePayout.amount)}
                </dd>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-ink-secondary">Discount / commission / deductions</dt>
                <dd className="text-ink-primary tabular-nums">
                  {formatCurrency(activePayout.commissionAndDeductions ?? 0)}
                </dd>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-ink-secondary">Payment method</dt>
                <dd className="text-ink-primary">{activePayout.paymentMethod || '—'}</dd>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-ink-secondary">Reference</dt>
                <dd className="font-mono text-ink-primary">
                  {activePayout.referenceNumber || '—'}
                </dd>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-ink-secondary">Disbursement date</dt>
                <dd className="text-ink-primary">
                  {activePayout.payoutDate ? formatDate(activePayout.payoutDate) : 'Pending'}
                </dd>
              </div>
            </dl>

            <div>
              <h3 className="text-xs font-semibold text-ink-secondary">
                Payout attempt & status history ({(activePayout.attemptHistory || []).length})
              </h3>
              <ul className="mt-2 divide-y divide-border rounded-card border border-border bg-surface text-xs">
                {(activePayout.attemptHistory || []).map((item) => (
                  <li key={item.id} className="px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 font-medium text-ink-primary">
                        <CheckCircle2 className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.5} />
                        {item.note}
                      </span>
                      <StatusBadge status={item.status} />
                    </div>
                    <p className="mt-1 text-[11px] text-ink-secondary">
                      {item.actor} · {formatDate(item.timestamp)}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : null}
      </Drawer>
    </div>
  );
}
