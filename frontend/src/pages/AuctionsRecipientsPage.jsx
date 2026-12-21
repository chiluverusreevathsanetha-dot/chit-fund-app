import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Edit3,
  Eye,
  Gavel,
  History,
  MoreHorizontal,
  Plus,
  Search,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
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
import { CreateAuctionModal } from '../components/auctions/CreateAuctionModal';
import { ConductAuctionModal } from '../components/auctions/ConductAuctionModal';
import { AuctionDetailDrawer } from '../components/auctions/AuctionDetailDrawer';
import { FriendshipRecipientModal } from '../components/auctions/FriendshipRecipientModal';
import { useDashboardData } from '../data/DashboardContext';
import { cn, formatCurrency, formatDate } from '../utils/formatters';

const STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'open', label: 'Open' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

export function AuctionsRecipientsPage() {
  const navigate = useNavigate();
  const { addToast } = useToast();
  const {
    assignFriendshipRecipient,
    auctions,
    changeFriendshipRecipient,
    confirmAuctionResult,
    correctCompletedAuction,
    createAuctionCycle,
    dividends,
    enrollments,
    friendshipRecipients,
    generatePayout,
    groups,
    members,
    payouts,
    schedules,
    updateAuctionDraft,
  } = useDashboardData();

  const [sectionTab, setSectionTab] = useState('auctions'); // 'auctions' | 'friendship'
  const [searchQuery, setSearchQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState('all');
  const [cycleFilter, setCycleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('all');

  // Auction Modals & Drawer
  const [createAuctionOpen, setCreateAuctionOpen] = useState(false);
  const [editingDraftAuction, setEditingDraftAuction] = useState(null);
  const [conductAuction, setConductAuction] = useState(null);
  const [correctionAuction, setCorrectionAuction] = useState(null);
  const [detailAuctionId, setDetailAuctionId] = useState(null);

  // Friendship Modals & Drawer
  const [recipientModalOpen, setRecipientModalOpen] = useState(false);
  const [changingRecipient, setChangingRecipient] = useState(null);
  const [historyRecipient, setHistoryRecipient] = useState(null);

  const auctionGroups = useMemo(() => groups.filter((g) => g.type === 'Auction'), [groups]);
  const friendshipGroups = useMemo(
    () => groups.filter((g) => g.type === 'Friendship'),
    [groups]
  );

  // Map (groupId, cycleNumber) -> payout & dividend
  const payoutByCycle = useMemo(() => {
    const map = new Map();
    payouts.forEach((p) => {
      const key = `${p.groupId}::${p.cycleNumber}`;
      const existing = map.get(key);
      if (!existing || existing.status === 'failed') {
        map.set(key, p);
      }
    });
    return map;
  }, [payouts]);

  const dividendByAuction = useMemo(() => {
    const map = new Map();
    dividends.forEach((d) => map.set(d.auctionId, d));
    return map;
  }, [dividends]);

  const cycleFilterOptions = useMemo(() => {
    const nums = Array.from(new Set(auctions.map((a) => a.cycleNumber))).sort((a, b) => a - b);
    return [
      { value: 'all', label: 'All cycles' },
      ...nums.map((n) => ({ value: String(n), label: `Cycle ${n}` })),
    ];
  }, [auctions]);

  const dateFilterOptions = useMemo(() => {
    const months = Array.from(
      new Set(auctions.map((a) => String(a.auctionDate || '').slice(0, 7)).filter(Boolean))
    ).sort();
    return [
      { value: 'all', label: 'All dates' },
      ...months.map((m) => ({ value: m, label: m })),
    ];
  }, [auctions]);

  const filteredAuctions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return auctions.filter((auc) => {
      if (groupFilter !== 'all' && auc.groupId !== groupFilter) return false;
      if (cycleFilter !== 'all' && String(auc.cycleNumber) !== cycleFilter) return false;
      if (statusFilter !== 'all' && auc.status !== statusFilter) return false;
      if (dateFilter !== 'all' && !String(auc.auctionDate || '').startsWith(dateFilter)) {
        return false;
      }
      if (q) {
        const hay = `${auc.id} ${auc.groupName} ${auc.winnerName || ''} cycle ${auc.cycleNumber}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [auctions, cycleFilter, dateFilter, groupFilter, searchQuery, statusFilter]);

  const filteredRecipients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return friendshipRecipients.filter((rec) => {
      if (groupFilter !== 'all' && rec.groupId !== groupFilter) return false;
      if (q) {
        const hay = `${rec.id} ${rec.groupName} ${rec.recipientName} cycle ${rec.cycleNumber}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [friendshipRecipients, groupFilter, searchQuery]);

  const auctionStats = useMemo(() => {
    const completed = auctions.filter((a) => a.status === 'completed');
    const openOrScheduled = auctions.filter(
      (a) => a.status === 'open' || a.status === 'scheduled' || a.status === 'in_progress'
    );
    const totalPool = completed.reduce((s, a) => s + (a.dividendPool || 0), 0);

    return {
      total: auctions.length,
      completedCount: completed.length,
      openCount: openOrScheduled.length,
      totalPool,
    };
  }, [auctions]);

  const detailAuction = useMemo(
    () => auctions.find((a) => a.id === detailAuctionId) || null,
    [auctions, detailAuctionId]
  );

  function getEligibleCountForAuction(auc) {
    const grp = groups.find((g) => g.id === auc.groupId);
    if (!grp) return 0;
    return enrollments.filter((e) => e.groupId === grp.id && e.status === 'active').length;
  }

  function getCycleContributionStatus(groupId, cycleNumber) {
    const cycleRows = schedules.filter(
      (s) => s.groupId === groupId && Number(s.cycleNumber) === Number(cycleNumber)
    );
    if (cycleRows.length === 0) return { label: 'No schedules', tone: 'upcoming' };
    const paid = cycleRows.filter((s) => s.status === 'paid').length;
    if (paid === cycleRows.length) return { label: `${paid}/${cycleRows.length} paid`, tone: 'paid' };
    return { label: `${paid}/${cycleRows.length} paid`, tone: 'partial' };
  }

  const auctionColumns = [
    {
      key: 'id',
      header: 'Auction',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-medium text-ink-primary">{row.id}</p>
          <p className="text-[11px] text-ink-secondary">{formatDate(row.auctionDate)}</p>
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
            Cycle {row.cycleNumber} · {getEligibleCountForAuction(row)} enrolled
          </p>
        </div>
      ),
    },
    {
      key: 'chitAmount',
      header: 'Chit / Expected',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <div>
          <p className="font-medium text-ink-primary tabular-nums">
            {formatCurrency(row.chitAmount)}
          </p>
          <p className="text-[11px] text-ink-secondary tabular-nums">
            Pool {formatCurrency(row.expectedMonthlyCollection)}
          </p>
        </div>
      ),
    },
    {
      key: 'winnerName',
      header: 'Winner & discount',
      render: (row) => (
        <div>
          <p className="whitespace-nowrap font-medium text-ink-primary">
            {row.winnerName || 'Awaiting bid'}
          </p>
          <p className="text-xs text-ink-secondary tabular-nums">
            {row.winningBidDiscount ? `Bid ${formatCurrency(row.winningBidDiscount)}` : '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'dividendPool',
      header: 'Comm. / Dividend',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <div>
          <p className="font-semibold text-brand tabular-nums">
            {row.dividendPool ? formatCurrency(row.dividendPool) : '—'}
          </p>
          <p className="text-[11px] text-ink-secondary tabular-nums">
            {row.commissionAmount ? `Comm ${formatCurrency(row.commissionAmount)}` : '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Auction',
      cellClassName: 'whitespace-nowrap',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'payoutStatus',
      header: 'Payout',
      cellClassName: 'whitespace-nowrap',
      render: (row) => {
        const p = payoutByCycle.get(`${row.groupId}::${row.cycleNumber}`);
        return p ? (
          <StatusBadge status={p.status} />
        ) : (
          <span className="text-xs text-ink-secondary">Not generated</span>
        );
      },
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
            label: 'View details',
            icon: Eye,
            onClick: () => setDetailAuctionId(row.id),
          },
        ];
        if (row.status !== 'completed' && row.status !== 'cancelled') {
          items.push({
            key: 'conduct',
            label: 'Conduct auction',
            icon: Gavel,
            onClick: () => setConductAuction(row),
          });
          items.push({
            key: 'edit',
            label: 'Edit draft',
            icon: Edit3,
            onClick: () => {
              setEditingDraftAuction(row);
              setCreateAuctionOpen(true);
            },
          });
        } else if (row.status === 'completed') {
          items.push({
            key: 'correct',
            label: 'Traceable correction',
            icon: Edit3,
            onClick: () => setCorrectionAuction(row),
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

  const friendshipColumns = [
    {
      key: 'id',
      header: 'Assignment',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-medium text-ink-primary">{row.id}</p>
          <p className="text-[11px] text-ink-secondary">{formatDate(row.scheduledDate)}</p>
        </div>
      ),
    },
    {
      key: 'groupName',
      header: 'Friendship group',
      render: (row) => (
        <div>
          <p className="whitespace-nowrap font-medium text-ink-primary">{row.groupName}</p>
          <p className="text-xs text-ink-secondary tabular-nums">Cycle {row.cycleNumber}</p>
        </div>
      ),
    },
    {
      key: 'recipientName',
      header: 'Designated recipient',
      render: (row) => (
        <div>
          <p className="whitespace-nowrap font-medium text-ink-primary">{row.recipientName}</p>
          <p className="font-mono text-xs text-ink-secondary">{row.recipientPhone}</p>
        </div>
      ),
    },
    {
      key: 'potAmount',
      header: 'Pot amount',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <span className="font-semibold text-ink-primary tabular-nums">
          {formatCurrency(row.potAmount)}
        </span>
      ),
    },
    {
      key: 'contribution',
      header: 'Contributions',
      cellClassName: 'whitespace-nowrap',
      render: (row) => {
        const st = getCycleContributionStatus(row.groupId, row.cycleNumber);
        return <StatusBadge status={st.tone} label={st.label} />;
      },
    },
    {
      key: 'recipientStatus',
      header: 'Recipient',
      cellClassName: 'whitespace-nowrap',
      render: (row) => <StatusBadge status={row.recipientStatus} />,
    },
    {
      key: 'payout',
      header: 'Payout',
      cellClassName: 'whitespace-nowrap',
      render: (row) => {
        const p = payoutByCycle.get(`${row.groupId}::${row.cycleNumber}`);
        return p ? (
          <StatusBadge status={p.status} />
        ) : (
          <span className="text-xs text-ink-secondary">Not generated</span>
        );
      },
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (row) => {
        const p = payoutByCycle.get(`${row.groupId}::${row.cycleNumber}`);
        const items = [
          {
            key: 'history',
            label: 'View assignment history',
            icon: History,
            onClick: () => setHistoryRecipient(row),
          },
          {
            key: 'change',
            label: 'Change recipient (with reason)',
            icon: Edit3,
            onClick: () => {
              setChangingRecipient(row);
              setRecipientModalOpen(true);
            },
          },
        ];

        if (!p || p.status === 'failed') {
          items.push({
            key: 'gen-payout',
            label: 'Generate pending payout',
            icon: Wallet,
            onClick: () => {
              try {
                const created = generatePayout({
                  sourceType: 'friendship',
                  sourceId: row.id,
                  dueDate: row.scheduledDate,
                });
                addToast({
                  title: `Payout generated (${created.id})`,
                  description: `${created.recipientName} · ${formatCurrency(
                    created.netPayableAmount
                  )} (Pending)`,
                  variant: 'success',
                });
              } catch (err) {
                addToast({
                  title: 'Could not generate payout',
                  description: err.message,
                  variant: 'danger',
                });
              }
            },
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

  const conductGroup = conductAuction
    ? groups.find((g) => g.id === conductAuction.groupId)
    : correctionAuction
    ? groups.find((g) => g.id === correctionAuction.groupId)
    : null;

  return (
    <div className="space-y-6">
      {/* Header & Module Navigation */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink-primary">
            Auctions & recipients
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Administer configurable Auction Chit bidding cycles and separate Friendship Chit
            recipient schedules
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {sectionTab === 'auctions' ? (
            <Button
              variant="primary"
              leftIcon={Plus}
              onClick={() => {
                setEditingDraftAuction(null);
                setCreateAuctionOpen(true);
              }}
            >
              Create auction cycle
            </Button>
          ) : (
            <Button
              variant="primary"
              leftIcon={UserCheck}
              onClick={() => {
                setChangingRecipient(null);
                setRecipientModalOpen(true);
              }}
            >
              Designate recipient
            </Button>
          )}
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="inline-flex flex-wrap gap-1 rounded-control border border-border bg-surface p-1 shadow-card">
        <button
          type="button"
          onClick={() => {
            setSectionTab('auctions');
            setGroupFilter('all');
          }}
          className={cn(
            'rounded-[6px] px-3.5 py-1.5 text-xs font-medium transition-colors',
            sectionTab === 'auctions'
              ? 'bg-brand text-white'
              : 'text-ink-secondary hover:text-ink-primary'
          )}
        >
          Auction Chits ({auctions.length})
        </button>
        <button
          type="button"
          onClick={() => {
            setSectionTab('friendship');
            setGroupFilter('all');
          }}
          className={cn(
            'rounded-[6px] px-3.5 py-1.5 text-xs font-medium transition-colors',
            sectionTab === 'friendship'
              ? 'bg-brand text-white'
              : 'text-ink-secondary hover:text-ink-primary'
          )}
        >
          Friendship Recipients ({friendshipRecipients.length})
        </button>
        <button
          type="button"
          onClick={() => navigate(APP_ROUTES.DIVIDENDS)}
          className="rounded-[6px] px-3.5 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-canvas hover:text-ink-primary"
        >
          Dividend Management ({dividends.length})
        </button>
      </div>

      {/* Metrics */}
      {sectionTab === 'auctions' ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label="Auction cycles"
            value={String(auctionStats.total)}
            comparison={`${auctionGroups.length} active Auction groups`}
            tone="neutral"
          />
          <MetricCard
            label="Completed auctions"
            value={String(auctionStats.completedCount)}
            comparison="Snapshots & rules preserved"
            tone="success"
          />
          <MetricCard
            label="Open / scheduled"
            value={String(auctionStats.openCount)}
            comparison="Awaiting bidding confirmation"
            tone={auctionStats.openCount > 0 ? 'warning' : 'neutral'}
          />
          <MetricCard
            label="Dividend pools generated"
            value={formatCurrency(auctionStats.totalPool)}
            comparison="Across completed cycles"
            tone="neutral"
            onClick={() => navigate(APP_ROUTES.DIVIDENDS)}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label="Friendship groups"
            value={String(friendshipGroups.length)}
            comparison="Zero-bidding rotation circles"
            tone="neutral"
          />
          <MetricCard
            label="Designated recipients"
            value={String(friendshipRecipients.length)}
            comparison="Assigned without duplicate cycles"
            tone="success"
          />
          <MetricCard
            label="Pending recipient payouts"
            value={String(
              payouts.filter(
                (p) =>
                  p.sourceType === 'friendship' &&
                  (p.status === 'pending' || p.status === 'approved')
              ).length
            )}
            comparison="Awaiting payout confirmation"
            tone="warning"
            onClick={() => navigate(APP_ROUTES.PAYOUTS)}
          />
          <MetricCard
            label="Disbursed friendship pots"
            value={String(
              payouts.filter((p) => p.sourceType === 'friendship' && p.status === 'disbursed')
                .length
            )}
            comparison="Explicitly confirmed payouts"
            tone="neutral"
          />
        </div>
      )}

      {/* Main Directory Table */}
      <Card>
        <CardHeader
          action={
            <span className="font-mono text-xs text-ink-secondary tabular-nums">
              {sectionTab === 'auctions'
                ? `${filteredAuctions.length} cycle(s)`
                : `${filteredRecipients.length} assignment(s)`}
            </span>
          }
        >
          <CardTitle>
            {sectionTab === 'auctions'
              ? 'Monthly auction cycles'
              : 'Friendship Chit recipient schedule'}
          </CardTitle>
          <CardDescription>
            {sectionTab === 'auctions'
              ? 'Configurable commission, dividend distribution, rounding, and cooldown rules per group'
              : 'Separate fixed-contribution recipient workflow with zero auction bidding'}
          </CardDescription>
        </CardHeader>

        {/* Search & Filters */}
        <div className="flex flex-col gap-3 border-b border-border bg-[#FAFBFD] px-5 py-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-secondary"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <input
              id="auctions-search"
              name="auctionsSearch"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                sectionTab === 'auctions'
                  ? 'Search auction, group, or winner'
                  : 'Search recipient, group, or ID'
              }
              aria-label="Search auctions or recipients"
              className="h-9 w-full rounded-control border border-border bg-surface pl-9 pr-3 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center">
            <Select
              aria-label="Filter by group"
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              options={[
                { value: 'all', label: 'All groups' },
                ...(sectionTab === 'auctions' ? auctionGroups : friendshipGroups).map((g) => ({
                  value: g.id,
                  label: g.name,
                })),
              ]}
              className="lg:w-44"
            />

            {sectionTab === 'auctions' ? (
              <>
                <Select
                  aria-label="Filter by cycle"
                  value={cycleFilter}
                  onChange={(e) => setCycleFilter(e.target.value)}
                  options={cycleFilterOptions}
                  className="lg:w-32"
                />
                <Select
                  aria-label="Filter by auction status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  options={STATUS_FILTER_OPTIONS}
                  className="lg:w-36"
                />
                <Select
                  aria-label="Filter by auction date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  options={dateFilterOptions}
                  className="lg:w-32"
                />
              </>
            ) : null}
          </div>
        </div>

        {sectionTab === 'auctions' ? (
          filteredAuctions.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={Gavel}
                title="No auction cycles match"
                description="Adjust your filters or create a new auction cycle."
              />
            </div>
          ) : (
            <DataTable
              columns={auctionColumns}
              data={filteredAuctions}
              onRowClick={(row) => setDetailAuctionId(row.id)}
            />
          )
        ) : filteredRecipients.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={Users}
              title="No recipient assignments found"
              description="Designate a Friendship Chit cycle recipient using the button above."
            />
          </div>
        ) : (
          <DataTable
            columns={friendshipColumns}
            data={filteredRecipients}
            onRowClick={(row) => setHistoryRecipient(row)}
          />
        )}
      </Card>

      {/* Modals & Drawers */}
      <CreateAuctionModal
        open={createAuctionOpen}
        onClose={() => {
          setCreateAuctionOpen(false);
          setEditingDraftAuction(null);
        }}
        auction={editingDraftAuction}
        auctionGroups={auctionGroups}
        existingAuctions={auctions}
        onCreate={createAuctionCycle}
        onUpdateDraft={updateAuctionDraft}
      />

      <ConductAuctionModal
        open={Boolean(conductAuction || correctionAuction)}
        onClose={() => {
          setConductAuction(null);
          setCorrectionAuction(null);
        }}
        auction={conductAuction || correctionAuction}
        group={conductGroup}
        members={members}
        enrollments={enrollments}
        auctions={auctions}
        schedules={schedules}
        correctionMode={Boolean(correctionAuction)}
        onConfirmAuction={confirmAuctionResult}
        onCorrectAuction={correctCompletedAuction}
      />

      <AuctionDetailDrawer
        open={Boolean(detailAuction)}
        onClose={() => setDetailAuctionId(null)}
        auction={detailAuction}
        dividend={detailAuction ? dividendByAuction.get(detailAuction.id) : null}
        payout={
          detailAuction
            ? payoutByCycle.get(`${detailAuction.groupId}::${detailAuction.cycleNumber}`)
            : null
        }
        onConduct={(auc) => setConductAuction(auc)}
        onEditDraft={(auc) => {
          setEditingDraftAuction(auc);
          setCreateAuctionOpen(true);
        }}
        onCorrect={(auc) => setCorrectionAuction(auc)}
      />

      <FriendshipRecipientModal
        open={recipientModalOpen}
        onClose={() => {
          setRecipientModalOpen(false);
          setChangingRecipient(null);
        }}
        existingRecord={changingRecipient}
        friendshipGroups={friendshipGroups}
        members={members}
        enrollments={enrollments}
        existingRecipients={friendshipRecipients}
        onAssign={assignFriendshipRecipient}
        onChangeRecipient={changeFriendshipRecipient}
      />

      <Drawer
        open={Boolean(historyRecipient)}
        onClose={() => setHistoryRecipient(null)}
        title={historyRecipient ? `${historyRecipient.id} · ${historyRecipient.groupName}` : ''}
        subtitle={
          historyRecipient
            ? `Cycle ${historyRecipient.cycleNumber} · Recipient ${historyRecipient.recipientName}`
            : ''
        }
        footer={
          <>
            {historyRecipient ? (
              <Button
                variant="secondary"
                onClick={() => {
                  const rec = historyRecipient;
                  setHistoryRecipient(null);
                  setChangingRecipient(rec);
                  setRecipientModalOpen(true);
                }}
              >
                Change recipient (with reason)
              </Button>
            ) : null}
            <Button variant="primary" onClick={() => setHistoryRecipient(null)}>
              Close
            </Button>
          </>
        }
      >
        {historyRecipient ? (
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between rounded-card border border-border bg-canvas p-4">
              <div>
                <p className="text-xs text-ink-secondary">Pot amount</p>
                <p className="mt-0.5 text-xl font-semibold text-ink-primary tabular-nums">
                  {formatCurrency(historyRecipient.potAmount)}
                </p>
              </div>
              <StatusBadge status={historyRecipient.recipientStatus} />
            </div>

            <div>
              <h3 className="text-xs font-semibold text-ink-secondary">
                Assignment & change history ({(historyRecipient.changeHistory || []).length})
              </h3>
              <ul className="mt-2 divide-y divide-border rounded-card border border-border bg-surface text-xs">
                {(historyRecipient.changeHistory || []).map((entry) => (
                  <li key={entry.id} className="px-4 py-3">
                    <div className="flex items-center gap-1.5 font-semibold text-ink-primary">
                      <CheckCircle2 className="h-3.5 w-3.5 text-status-success" strokeWidth={1.5} />
                      <span>{entry.action}</span>
                    </div>
                    <p className="mt-1 text-ink-secondary">Reason: {entry.reason}</p>
                    <p className="mt-0.5 text-[11px] text-ink-secondary">
                      {entry.actor} · {formatDate(entry.timestamp)}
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
