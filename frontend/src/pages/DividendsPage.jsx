import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Eye, Info, MoreHorizontal, Plus } from 'lucide-react';
import { APP_ROUTES } from '../constants/routes';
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
  MetricCard,
  Select,
  StatusBadge,
  useToast,
} from '../components/ui';
import { useDashboardData } from '../data/DashboardContext';
import { formatCurrency, formatDate } from '../utils/formatters';

export function DividendsPage() {
  const navigate = useNavigate();
  const { addToast } = useToast();
  const {
    auctions,
    confirmDividendRecord,
    dividends,
    generateDividendForAuction,
    groups,
  } = useDashboardData();

  const [groupFilter, setGroupFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [activeDividendId, setActiveDividendId] = useState(null);

  const auctionGroups = useMemo(() => groups.filter((g) => g.type === 'Auction'), [groups]);

  // Completed auctions missing a dividend record
  const unlinkedCompletedAuctions = useMemo(() => {
    const linkedIds = new Set(dividends.map((d) => d.auctionId));
    return auctions.filter((a) => a.status === 'completed' && !linkedIds.has(a.id));
  }, [auctions, dividends]);

  const filteredDividends = useMemo(() => {
    return dividends.filter((d) => {
      if (groupFilter !== 'all' && d.groupId !== groupFilter) return false;
      if (statusFilter !== 'all' && d.allocationStatus !== statusFilter) return false;
      return true;
    });
  }, [dividends, groupFilter, statusFilter]);

  const stats = useMemo(() => {
    const totalPool = filteredDividends.reduce((s, d) => s + d.dividendPool, 0);
    const pendingCount = filteredDividends.filter((d) => d.allocationStatus === 'pending_review').length;
    const confirmedCount = filteredDividends.filter((d) => d.allocationStatus === 'confirmed').length;
    return {
      total: filteredDividends.length,
      totalPool,
      pendingCount,
      confirmedCount,
    };
  }, [filteredDividends]);

  const activeDividend = useMemo(
    () => dividends.find((d) => d.id === activeDividendId) || null,
    [activeDividendId, dividends]
  );

  function handleGenerateMissing() {
    if (unlinkedCompletedAuctions.length === 0) return;
    let count = 0;
    for (const auc of unlinkedCompletedAuctions) {
      generateDividendForAuction(auc.id);
      count += 1;
    }
    addToast({
      title: `Generated ${count} dividend record(s)`,
      description: 'Linked to completed auction calculation snapshots.',
      variant: 'success',
    });
  }

  function handleConfirm(div) {
    const updated = confirmDividendRecord(div.id);
    addToast({
      title: `Dividend confirmed (${updated.id})`,
      description: `${updated.groupName} Cycle ${updated.cycleNumber} · ${formatCurrency(
        updated.dividendPerMember
      )} per member.`,
      variant: 'success',
    });
  }

  const columns = [
    {
      key: 'id',
      header: 'Dividend ID',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-medium text-ink-primary">{row.id}</p>
          <p className="font-mono text-[11px] text-ink-secondary">Linked {row.auctionId}</p>
        </div>
      ),
    },
    {
      key: 'groupName',
      header: 'Group & cycle',
      render: (row) => (
        <div>
          <p className="whitespace-nowrap font-medium text-ink-primary">{row.groupName}</p>
          <p className="text-xs text-ink-secondary tabular-nums">Cycle {row.cycleNumber}</p>
        </div>
      ),
    },
    {
      key: 'dividendPool',
      header: 'Dividend pool',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <span className="font-semibold text-ink-primary tabular-nums">
          {formatCurrency(row.dividendPool)}
        </span>
      ),
    },
    {
      key: 'eligibleMemberCount',
      header: 'Eligible members',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <span className="font-mono text-xs text-ink-primary tabular-nums">
          {row.eligibleMemberCount}
        </span>
      ),
    },
    {
      key: 'dividendPerMember',
      header: 'Per member',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <span className="font-semibold text-[#116B49] tabular-nums">
          {formatCurrency(row.dividendPerMember)}
        </span>
      ),
    },
    {
      key: 'unallocatedRemainder',
      header: 'Remainder',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <span className="text-xs text-ink-secondary tabular-nums">
          {formatCurrency(row.unallocatedRemainder)}
        </span>
      ),
    },
    {
      key: 'allocationStatus',
      header: 'Status',
      cellClassName: 'whitespace-nowrap',
      render: (row) => <StatusBadge status={row.allocationStatus} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (row) => {
        const items = [
          {
            key: 'inspect',
            label: 'Inspect breakdown',
            icon: Eye,
            onClick: () => setActiveDividendId(row.id),
          },
        ];
        if (row.allocationStatus === 'pending_review') {
          items.unshift({
            key: 'confirm',
            label: 'Confirm allocation',
            icon: Check,
            onClick: () => handleConfirm(row),
          });
        }
        return (
          <Dropdown
            align="right"
            widthClass="w-48"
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
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink-primary">
            Dividend management
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Review and confirm per-member dividend allocations linked to completed auction cycles
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {unlinkedCompletedAuctions.length > 0 ? (
            <Button variant="primary" leftIcon={Plus} onClick={handleGenerateMissing}>
              Generate ({unlinkedCompletedAuctions.length}) missing dividend(s)
            </Button>
          ) : null}
          <Button variant="secondary" onClick={() => navigate(APP_ROUTES.AUCTIONS_RECIPIENTS)}>
            Back to Auctions & Recipients
          </Button>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Dividend cycles"
          value={String(stats.total)}
          comparison="Linked to completed auctions"
          tone="neutral"
        />
        <MetricCard
          label="Total dividend pools"
          value={formatCurrency(stats.totalPool)}
          comparison="After configured commission"
          tone="success"
        />
        <MetricCard
          label="Pending review"
          value={String(stats.pendingCount)}
          comparison="Awaiting organizer confirmation"
          tone={stats.pendingCount > 0 ? 'warning' : 'neutral'}
        />
        <MetricCard
          label="Confirmed allocations"
          value={String(stats.confirmedCount)}
          comparison="Snapshot preserved"
          tone="neutral"
        />
      </div>

      <div className="flex items-start gap-2.5 rounded-control border border-[#D3E0FA] bg-brand-subtle px-4 py-3 text-xs text-[#2452BF]">
        <Info className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
        <p className="leading-4">
          Dividend allocations represent cycle discounts/distributions derived from confirmed auction
          calculations. They are never treated as cash payouts until a linked Payout record is
          explicitly disbursed.
        </p>
      </div>

      <Card>
        <CardHeader
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Select
                aria-label="Filter dividends by group"
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All Auction groups' },
                  ...auctionGroups.map((g) => ({ value: g.id, label: g.name })),
                ]}
                className="w-44"
              />
              <Select
                aria-label="Filter dividends by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All statuses' },
                  { value: 'pending_review', label: 'Pending review' },
                  { value: 'confirmed', label: 'Confirmed' },
                ]}
                className="w-40"
              />
            </div>
          }
        >
          <CardTitle>Cycle dividend records</CardTitle>
          <CardDescription>
            Duplicate generation per cycle is blocked; calculation breakdowns remain linked
          </CardDescription>
        </CardHeader>

        {filteredDividends.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title="No dividend records found"
              description="Complete an Auction Chit cycle to generate linked dividend records."
            />
          </div>
        ) : (
          <DataTable
            columns={columns}
            data={filteredDividends}
            onRowClick={(row) => setActiveDividendId(row.id)}
          />
        )}
      </Card>

      {/* Dividend Breakdown Drawer */}
      <Drawer
        open={Boolean(activeDividend)}
        onClose={() => setActiveDividendId(null)}
        title={activeDividend ? `${activeDividend.id} · ${activeDividend.groupName}` : ''}
        subtitle={
          activeDividend
            ? `Cycle ${activeDividend.cycleNumber} · Linked Auction ${activeDividend.auctionId}`
            : ''
        }
        width="lg"
        footer={
          <>
            {activeDividend?.allocationStatus === 'pending_review' ? (
              <Button
                variant="primary"
                leftIcon={Check}
                onClick={() => {
                  handleConfirm(activeDividend);
                }}
              >
                Confirm dividend allocation
              </Button>
            ) : null}
            <Button variant="secondary" onClick={() => setActiveDividendId(null)}>
              Close
            </Button>
          </>
        }
      >
        {activeDividend ? (
          <div className="space-y-5 text-sm">
            <div className="flex items-center justify-between rounded-card border border-border bg-canvas p-4">
              <div>
                <p className="text-xs text-ink-secondary">Dividend per eligible member</p>
                <p className="mt-0.5 text-2xl font-semibold text-[#116B49] tabular-nums">
                  {formatCurrency(activeDividend.dividendPerMember)}
                </p>
              </div>
              <StatusBadge status={activeDividend.allocationStatus} />
            </div>

            <dl className="divide-y divide-border rounded-card border border-border bg-surface text-xs">
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-ink-secondary">Net dividend pool</dt>
                <dd className="font-semibold text-ink-primary tabular-nums">
                  {formatCurrency(activeDividend.dividendPool)}
                </dd>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-ink-secondary">Eligible members</dt>
                <dd className="font-mono text-ink-primary">{activeDividend.eligibleMemberCount}</dd>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-ink-secondary">Total distributed</dt>
                <dd className="font-semibold text-ink-primary tabular-nums">
                  {formatCurrency(activeDividend.totalDistributed)}
                </dd>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-ink-secondary">Unallocated remainder</dt>
                <dd className="font-medium text-ink-primary tabular-nums">
                  {formatCurrency(activeDividend.unallocatedRemainder)} (
                  {String(activeDividend.remainderHandling || '').replace(/_/g, ' ')})
                </dd>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-ink-secondary">Created on</dt>
                <dd className="text-ink-secondary">{formatDate(activeDividend.createdAt)}</dd>
              </div>
            </dl>
          </div>
        ) : null}
      </Drawer>
    </div>
  );
}
