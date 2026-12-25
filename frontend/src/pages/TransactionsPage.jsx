import { useMemo, useState } from 'react';
import {
  ArrowDownUp,
  ChevronLeft,
  ChevronRight,
  Eye,
  MoreHorizontal,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShieldCheck,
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
  Input,
  MetricCard,
  Select,
  StatusBadge,
} from '../components/ui';
import { RecordPaymentModal } from '../components/collections/RecordPaymentModal';
import { TransactionDetailDrawer } from '../components/collections/TransactionDetailDrawer';
import { ReceiptModal } from '../components/collections/ReceiptModal';
import { ReversePaymentModal } from '../components/collections/ReversePaymentModal';
import { useDashboardData } from '../data/DashboardContext';
import {
  fromPaise,
  getReversalForTransaction,
  PAYMENT_METHODS,
  toPaise,
} from '../domain/financialLedger';
import { filterLedgerTransactions } from '../domain/reportsEngine';
import { formatCurrency, formatDate } from '../utils/formatters';

export function TransactionsPage() {
  const {
    allocations,
    allObligations,
    auditLogs,
    groups,
    isReversed,
    openObligations,
    recordPayment,
    referenceDate,
    reverseTransaction,
    settings,
    transactions,
  } = useDashboardData();

  const [search, setSearch] = useState('');
  const [groupId, setGroupId] = useState('all');
  const [paymentMethod, setPaymentMethod] = useState('all');
  const [transactionType, setTransactionType] = useState('all');
  const [reversalFilter, setReversalFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState('date_desc');
  const [page, setPage] = useState(1);

  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentObligationId, setPaymentObligationId] = useState('');
  const [activeTransactionId, setActiveTransactionId] = useState(null);
  const [receiptTransaction, setReceiptTransaction] = useState(null);
  const [reversalTransaction, setReversalTransaction] = useState(null);

  const pageSize = settings?.preferences?.tablePageSize || 10;

  const activeTransaction = useMemo(
    () => transactions.find((t) => t.id === activeTransactionId) || null,
    [activeTransactionId, transactions]
  );

  // Compute summary metrics across all ledger entries (never hides reversals)
  const summary = useMemo(() => {
    const receiptTxns = transactions.filter((t) => t.transactionType === 'receipt');
    const reversalTxns = transactions.filter((t) => t.transactionType === 'reversal');

    const grossPaise = receiptTxns.reduce((sum, t) => sum + toPaise(t.amount), 0);
    const reversedPaise = reversalTxns.reduce((sum, t) => sum + toPaise(t.amount), 0);
    const netPaise = grossPaise - reversedPaise;
    const reversedOriginalCount = receiptTxns.filter((t) => isReversed(t.id)).length;

    return {
      totalEntries: transactions.length,
      receiptCount: receiptTxns.length,
      reversalCount: reversalTxns.length,
      reversedOriginalCount,
      grossAmount: fromPaise(grossPaise),
      reversedAmount: fromPaise(reversedPaise),
      netCollected: fromPaise(netPaise),
    };
  }, [isReversed, transactions]);

  const filteredRows = useMemo(() => {
    const base = filterLedgerTransactions(transactions, {
      search,
      groupId,
      paymentMethod,
      transactionType,
      reversalFilter,
      dateFrom,
      dateTo,
    });

    const sorted = [...base];
    sorted.sort((a, b) => {
      if (sortBy === 'date_asc') {
        return String(a.paymentDate || a.receivedAt).localeCompare(
          String(b.paymentDate || b.receivedAt)
        );
      }
      if (sortBy === 'amount_desc') return toPaise(b.amount) - toPaise(a.amount);
      if (sortBy === 'amount_asc') return toPaise(a.amount) - toPaise(b.amount);
      if (sortBy === 'receipt_asc') {
        return String(a.receiptNumber).localeCompare(String(b.receiptNumber));
      }
      // default date_desc -> newest recordedAt / paymentDate first
      return String(b.recordedAt || b.receivedAt || b.paymentDate).localeCompare(
        String(a.recordedAt || a.receivedAt || a.paymentDate)
      );
    });

    return sorted;
  }, [dateFrom, dateTo, groupId, paymentMethod, reversalFilter, search, sortBy, transactionType, transactions]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, pageSize, safePage]);

  const allocationsCountByTx = useMemo(() => {
    const map = new Map();
    allocations.forEach((a) => {
      map.set(a.transactionId, (map.get(a.transactionId) || 0) + 1);
    });
    return map;
  }, [allocations]);

  function resetFilters() {
    setSearch('');
    setGroupId('all');
    setPaymentMethod('all');
    setTransactionType('all');
    setReversalFilter('all');
    setDateFrom('');
    setDateTo('');
    setSortBy('date_desc');
    setPage(1);
  }

  const columns = [
    {
      key: 'id',
      header: 'Transaction / Receipt',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-semibold text-ink-primary">{row.receiptNumber}</p>
          <p className="mt-0.5 font-mono text-[11px] text-ink-secondary">{row.id}</p>
        </div>
      ),
    },
    {
      key: 'member',
      header: 'Member & group',
      render: (row) => (
        <div>
          <p className="text-[13px] font-medium text-ink-primary whitespace-nowrap">
            {row.memberName}{' '}
            <span className="font-mono text-[11px] text-ink-secondary">({row.memberId})</span>
          </p>
          <p className="text-xs text-ink-secondary whitespace-nowrap">
            {row.groupName}
            {row.cycleNumber ? ` · Cycle ${row.cycleNumber}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'transactionType',
      header: 'Type & link',
      render: (row) => {
        const revRecord =
          row.transactionType === 'receipt'
            ? getReversalForTransaction(row.id, transactions)
            : null;
        const allocCount = allocationsCountByTx.get(row.id) || 0;
        return (
          <div className="text-xs">
            <p className="font-medium text-ink-primary">
              {row.transactionType === 'reversal' ? 'Compensating reversal' : 'Payment receipt'}
            </p>
            <p className="text-[11px] text-ink-secondary">
              {row.transactionType === 'reversal'
                ? `Reverses ${row.reversedReceiptNumber || row.reversedTransactionId}`
                : revRecord
                  ? `Reversed by ${revRecord.receiptNumber}`
                  : `${allocCount} obligation allocation${allocCount === 1 ? '' : 's'}`}
            </p>
          </div>
        );
      },
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <span
          className={
            row.transactionType === 'reversal'
              ? 'font-semibold text-status-danger tabular-nums'
              : 'font-semibold text-ink-primary tabular-nums'
          }
        >
          {row.transactionType === 'reversal' ? '-' : ''}
          {formatCurrency(row.amount)}
        </span>
      ),
    },
    {
      key: 'paymentMethod',
      header: 'Method & ref',
      render: (row) => (
        <div className="text-xs whitespace-nowrap">
          <p className="font-medium text-ink-primary">{row.paymentMethod}</p>
          <p className="font-mono text-[11px] text-ink-secondary">{row.referenceNumber || '—'}</p>
        </div>
      ),
    },
    {
      key: 'paymentDate',
      header: 'Payment / Recorded',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <div className="text-xs">
          <p className="font-medium text-ink-primary">
            {formatDate(row.paymentDate || row.receivedAt)}
          </p>
          <p className="font-mono text-[11px] text-ink-secondary">
            {String(row.recordedAt || row.receivedAt || '').slice(0, 16).replace('T', ' ')}
          </p>
        </div>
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
        const revExists = row.transactionType === 'receipt' && isReversed(row.id);
        const items = [
          {
            key: 'details',
            label: 'Inspect allocations & audit',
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
          if (!revExists) {
            items.push({ type: 'divider' });
            items.push({
              key: 'reverse',
              label: 'Create compensating reversal',
              icon: RotateCcw,
              danger: true,
              onClick: () => setReversalTransaction(row),
            });
          }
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
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink-primary">
            Transaction ledger
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Append-only ledger of payment receipts, multi-obligation allocations, and compensating
            reversals.
          </p>
        </div>

        <Button
          variant="primary"
          leftIcon={Plus}
          onClick={() => {
            setPaymentObligationId('');
            setPaymentModalOpen(true);
          }}
        >
          Record payment
        </Button>
      </div>

      {/* Immutability Notice */}
      <div className="flex items-start gap-2.5 rounded-card border border-border bg-surface px-4 py-3 text-xs text-ink-secondary">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand" strokeWidth={1.5} />
        <p className="leading-4">
          <span className="font-semibold text-ink-primary">Immutable ledger policy:</span> Original
          receipts and allocations are never overwritten or deleted. Corrections appear as linked
          compensating reversals so both entries remain visible in statements and audits.
        </p>
      </div>

      {/* Summary Metric Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Gross receipts recorded"
          value={formatCurrency(summary.grossAmount)}
          comparison={`${summary.receiptCount} receipt transaction(s)`}
          tone="neutral"
        />
        <MetricCard
          label="Compensating reversals"
          value={formatCurrency(summary.reversedAmount)}
          comparison={`${summary.reversalCount} reversal entr${summary.reversalCount === 1 ? 'y' : 'ies'}`}
          tone={summary.reversalCount > 0 ? 'warning' : 'neutral'}
        />
        <MetricCard
          label="Net settled receipts"
          value={formatCurrency(summary.netCollected)}
          comparison={`${summary.receiptCount - summary.reversedOriginalCount} active receipt(s)`}
          tone="success"
        />
        <MetricCard
          label="Total ledger entries"
          value={String(summary.totalEntries)}
          comparison={`${allocations.length} allocation rows linked`}
          tone="neutral"
        />
      </div>

      {/* Search & Filter Toolbar */}
      <Card>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            <Input
              label="Search ledger"
              placeholder="Receipt #, TXN ID, member, ref..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              leftAdornment={<Search className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />}
            />
            <Select
              label="Chit group"
              value={groupId}
              onChange={(e) => {
                setGroupId(e.target.value);
                setPage(1);
              }}
              options={[
                { value: 'all', label: 'All chit groups' },
                ...groups.map((g) => ({ value: g.id, label: g.name })),
              ]}
            />
            <Select
              label="Payment method"
              value={paymentMethod}
              onChange={(e) => {
                setPaymentMethod(e.target.value);
                setPage(1);
              }}
              options={[
                { value: 'all', label: 'All methods' },
                ...PAYMENT_METHODS.map((m) => ({ value: m, label: m })),
              ]}
            />
            <Select
              label="Entry type"
              value={transactionType}
              onChange={(e) => {
                setTransactionType(e.target.value);
                setPage(1);
              }}
              options={[
                { value: 'all', label: 'All receipts & reversals' },
                { value: 'receipt', label: 'Receipts only' },
                { value: 'reversal', label: 'Compensating reversals only' },
              ]}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            <Select
              label="Reversal visibility"
              value={reversalFilter}
              onChange={(e) => {
                setReversalFilter(e.target.value);
                setPage(1);
              }}
              options={[
                { value: 'all', label: 'Show active & reversed' },
                { value: 'active_only', label: 'Active non-reversed receipts' },
                { value: 'reversed_only', label: 'Reversed receipts & reversals' },
              ]}
            />
            <Input
              label="From date"
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
            />
            <Input
              label="To date"
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
            />
            <Select
              label="Sort order"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              options={[
                { value: 'date_desc', label: 'Newest recorded first' },
                { value: 'date_asc', label: 'Oldest payment date first' },
                { value: 'amount_desc', label: 'Highest amount first' },
                { value: 'amount_asc', label: 'Lowest amount first' },
                { value: 'receipt_asc', label: 'Receipt number (A-Z)' },
              ]}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-xs text-ink-secondary">
            <span>
              Showing{' '}
              <span className="font-semibold text-ink-primary tabular-nums">
                {filteredRows.length}
              </span>{' '}
              matching transaction{filteredRows.length === 1 ? '' : 's'}
            </span>
            <div className="flex items-center gap-2">
              <ArrowDownUp className="h-3.5 w-3.5" strokeWidth={1.5} />
              <Button size="sm" variant="secondary" onClick={resetFilters}>
                Reset filters
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Ledger Table */}
      <Card>
        <CardHeader
          action={
            <span className="font-mono text-xs text-ink-secondary tabular-nums">
              Page {safePage} of {totalPages}
            </span>
          }
        >
          <CardTitle>Recorded ledger entries</CardTitle>
          <CardDescription>
            Select any row to inspect original metadata, allocated obligations, receipt, and
            reversal links
          </CardDescription>
        </CardHeader>

        <DataTable
          columns={columns}
          data={paginatedRows}
          selectedId={activeTransaction?.id}
          onRowClick={(row) => setActiveTransactionId(row.id)}
          emptyTitle="No transactions match your filters"
          emptyDescription="Adjust the search query, date range, or reversal filter to view historical records."
        />

        {totalPages > 1 ? (
          <div className="flex items-center justify-between border-t border-border px-5 py-3 text-xs text-ink-secondary">
            <span>
              Showing {(safePage - 1) * pageSize + 1}–
              {Math.min(safePage * pageSize, filteredRows.length)} of {filteredRows.length}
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
        ) : null}
      </Card>

      {/* Drawers & Modals */}
      <TransactionDetailDrawer
        open={Boolean(activeTransaction)}
        onClose={() => setActiveTransactionId(null)}
        transaction={activeTransaction}
        transactions={transactions}
        allocations={allocations}
        obligations={allObligations}
        auditLogs={auditLogs}
        onRecordFollowUp={(obId) => {
          setPaymentObligationId(obId);
          setPaymentModalOpen(true);
        }}
        onOpenReceipt={(txn) => setReceiptTransaction(txn)}
        onOpenReversal={(txn) => setReversalTransaction(txn)}
      />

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
