import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Eye,
  Layers,
  MoreHorizontal,
  Plus,
  Search,
} from 'lucide-react';
import { APP_ROUTES } from '../constants/routes';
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
import { GroupWizardModal } from '../components/groups/GroupWizardModal';
import { GroupDetailView } from '../components/groups/GroupDetailView';
import { useDashboardData } from '../data/DashboardContext';
import { formatCurrency, formatMonthYear } from '../utils/formatters';

const PAGE_SIZE = 8;

const TYPE_FILTER_OPTIONS = [
  { value: 'all', label: 'All types' },
  { value: 'Auction', label: 'Auction Chit' },
  { value: 'Friendship', label: 'Friendship Chit' },
];

const STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'active', label: 'Active' },
  { value: 'draft', label: 'Draft' },
  { value: 'paused', label: 'Paused' },
  { value: 'completed', label: 'Completed' },
];

const SORT_OPTIONS = [
  { value: 'name_asc', label: 'Group name (A–Z)' },
  { value: 'chit_desc', label: 'Chit amount (High–Low)' },
  { value: 'installment_desc', label: 'Installment (High–Low)' },
  { value: 'members_desc', label: 'Capacity (High–Low)' },
];

export function ChitGroupsPage({
  selectedSearchItem,
  onClearSearchSelection,
  initialGroupId,
  onClearInitialGroupId,
  onOpenMemberById,
}) {
  const navigate = useNavigate();
  const {
    groups,
    members,
    enrollments,
    createGroup,
    updateGroup,
    assignMemberToGroup,
    removeMemberFromGroup,
  } = useDashboardData();

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('name_asc');
  const [page, setPage] = useState(1);

  const [wizardOpen, setWizardOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState(null);
  const [selectedGroupId, setSelectedGroupId] = useState(null);

  useEffect(() => {
    if (selectedSearchItem?.type === 'group' && selectedSearchItem.payload?.id) {
      setSelectedGroupId(selectedSearchItem.payload.id);
      onClearSearchSelection?.();
    }
  }, [onClearSearchSelection, selectedSearchItem]);

  useEffect(() => {
    if (initialGroupId) {
      setSelectedGroupId(initialGroupId);
      onClearInitialGroupId?.();
    }
  }, [initialGroupId, onClearInitialGroupId]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, typeFilter, statusFilter, sortBy]);

  // Map groupId -> enrolled member objects
  const groupEnrollmentsMap = useMemo(() => {
    const map = new Map();
    groups.forEach((g) => map.set(g.id, []));

    enrollments.forEach((enr) => {
      if (enr.status !== 'active') return;
      const member = members.find((m) => m.id === enr.memberId);
      if (!member) return;
      const list = map.get(enr.groupId) || [];
      list.push({ id: enr.id, enrollment: enr, member });
      map.set(enr.groupId, list);
    });

    return map;
  }, [enrollments, groups, members]);

  const groupSummary = useMemo(() => {
    const auctionGroups = groups.filter((g) => g.type === 'Auction');
    const friendshipGroups = groups.filter((g) => g.type === 'Friendship');
    const totalCapacity = groups.reduce((sum, g) => sum + g.memberCount, 0);
    const totalAssigned = groups.reduce(
      (sum, g) => sum + (groupEnrollmentsMap.get(g.id) || []).length,
      0
    );
    const activeCount = groups.filter((g) => g.status === 'active').length;

    return {
      totalGroups: groups.length,
      activeCount,
      auctionCount: auctionGroups.length,
      auctionValue: auctionGroups.reduce((sum, g) => sum + g.chitAmount, 0),
      friendshipCount: friendshipGroups.length,
      friendshipValue: friendshipGroups.reduce((sum, g) => sum + g.chitAmount, 0),
      totalAssigned,
      totalCapacity,
    };
  }, [groupEnrollmentsMap, groups]);

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const list = groups.filter((g) => {
      if (typeFilter !== 'all' && g.type !== typeFilter) return false;
      if (statusFilter !== 'all' && g.status !== statusFilter) return false;
      if (q) {
        const hay = `${g.id} ${g.name} ${g.type} ${g.description || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'name_asc') return a.name.localeCompare(b.name);
      if (sortBy === 'chit_desc') return b.chitAmount - a.chitAmount;
      if (sortBy === 'installment_desc') return b.monthlyInstallment - a.monthlyInstallment;
      if (sortBy === 'members_desc') return b.memberCount - a.memberCount;
      return 0;
    });
  }, [groups, searchQuery, sortBy, statusFilter, typeFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredGroups.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedGroups = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredGroups.slice(start, start + PAGE_SIZE);
  }, [filteredGroups, safePage]);

  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) || null,
    [groups, selectedGroupId]
  );

  function handleSaveWizard(draft) {
    if (editingGroup) {
      return updateGroup(editingGroup.id, draft);
    }
    return createGroup(draft);
  }

  function resetFilters() {
    setSearchQuery('');
    setTypeFilter('all');
    setStatusFilter('all');
    setSortBy('name_asc');
  }

  const editingAssignedIds = useMemo(() => {
    if (!editingGroup) return [];
    return (groupEnrollmentsMap.get(editingGroup.id) || []).map((item) => item.member.id);
  }, [editingGroup, groupEnrollmentsMap]);

  if (selectedGroup) {
    return (
      <>
        <GroupDetailView
          group={selectedGroup}
          enrolledMembers={groupEnrollmentsMap.get(selectedGroup.id) || []}
          allMembers={members}
          onBack={() => setSelectedGroupId(null)}
          onEdit={(grp) => {
            setEditingGroup(grp);
            setWizardOpen(true);
          }}
          onAssignMember={assignMemberToGroup}
          onRemoveMember={removeMemberFromGroup}
          onOpenMember={(mem) => {
            onOpenMemberById?.(mem.id);
            navigate(APP_ROUTES.MEMBERS);
          }}
        />

        <GroupWizardModal
          open={wizardOpen}
          onClose={() => {
            setWizardOpen(false);
            setEditingGroup(null);
          }}
          group={editingGroup}
          initialAssignedIds={editingAssignedIds}
          existingGroups={groups}
          members={members}
          onSave={handleSaveWizard}
        />
      </>
    );
  }

  const columns = [
    {
      key: 'name',
      header: 'Chit group',
      render: (row) => (
        <div>
          <p className="font-medium text-ink-primary">{row.name}</p>
          <p className="font-mono text-xs text-ink-secondary">{row.id}</p>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Type',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <span className="inline-flex items-center rounded-[6px] border border-border bg-canvas px-2 py-0.5 text-xs font-medium text-ink-primary">
          {row.type}
        </span>
      ),
    },
    {
      key: 'chitAmount',
      header: 'Chit amount',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <span className="font-semibold text-ink-primary tabular-nums">
          {formatCurrency(row.chitAmount)}
        </span>
      ),
    },
    {
      key: 'monthlyInstallment',
      header: 'Installment',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <span className="text-ink-primary tabular-nums">
          {formatCurrency(row.monthlyInstallment)}
        </span>
      ),
    },
    {
      key: 'members',
      header: 'Members',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (row) => {
        const assigned = (groupEnrollmentsMap.get(row.id) || []).length;
        return (
          <span className="font-mono text-xs font-medium text-ink-primary tabular-nums">
            {assigned} / {row.memberCount}
          </span>
        );
      },
    },
    {
      key: 'period',
      header: 'Period & due day',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <div>
          <p className="text-xs text-ink-primary">
            {formatMonthYear(row.startMonth)} – {formatMonthYear(row.endMonth)}
          </p>
          <p className="text-[11px] text-ink-secondary">Due day {row.dueDay} monthly</p>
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
      render: (row) => (
        <Dropdown
          align="right"
          widthClass="w-44"
          trigger={
            <button
              type="button"
              aria-label={`Actions for ${row.name}`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-control border border-transparent text-ink-secondary transition-colors hover:border-border hover:bg-canvas hover:text-ink-primary"
            >
              <MoreHorizontal className="h-4 w-4" strokeWidth={1.5} />
            </button>
          }
          items={[
            {
              key: 'view',
              label: 'View details',
              icon: Eye,
              onClick: () => setSelectedGroupId(row.id),
            },
            {
              key: 'edit',
              label: 'Edit group',
              icon: Edit3,
              onClick: () => {
                setEditingGroup(row);
                setWizardOpen(true);
              },
            },
          ]}
        />
      ),
    },
  ];

  const hasActiveFilters =
    searchQuery.trim() !== '' || typeFilter !== 'all' || statusFilter !== 'all';

  return (
    <div className="space-y-6">
      {/* Page Title & Primary Action */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink-primary">
            Chit groups
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Configure Auction and Friendship chits, initial payment policies, rules, and rosters
          </p>
        </div>

        <Button
          variant="primary"
          leftIcon={Plus}
          onClick={() => {
            setEditingGroup(null);
            setWizardOpen(true);
          }}
        >
          Create chit group
        </Button>
      </div>

      {/* Four Summary Metric Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Total chit groups"
          value={String(groupSummary.totalGroups)}
          comparison={`${groupSummary.activeCount} active groups`}
          tone="success"
        />
        <MetricCard
          label="Auction chits"
          value={String(groupSummary.auctionCount)}
          comparison={`${formatCurrency(groupSummary.auctionValue)} total pool`}
          tone="neutral"
        />
        <MetricCard
          label="Friendship chits"
          value={String(groupSummary.friendshipCount)}
          comparison={`${formatCurrency(groupSummary.friendshipValue)} total pool`}
          tone="neutral"
        />
        <MetricCard
          label="Assigned member seats"
          value={`${groupSummary.totalAssigned} / ${groupSummary.totalCapacity}`}
          comparison="Across all configured groups"
          tone="neutral"
        />
      </div>

      {/* Directory Table Card */}
      <Card>
        <CardHeader
          action={
            <span className="font-mono text-xs text-ink-secondary tabular-nums">
              {filteredGroups.length} {filteredGroups.length === 1 ? 'group' : 'groups'}
            </span>
          }
        >
          <CardTitle>Group directory</CardTitle>
          <CardDescription>
            Select any group to view configured rules, initial payment treatment, and assigned members
          </CardDescription>
        </CardHeader>

        {/* Search, Filter & Sort Bar */}
        <div className="flex flex-col gap-3 border-b border-border bg-[#FAFBFD] px-5 py-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-secondary"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <input
              id="group-directory-search"
              name="groupSearch"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search group name or ID"
              aria-label="Search chit groups by name or ID"
              className="h-9 w-full rounded-control border border-border bg-surface pl-9 pr-3 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:flex lg:items-center">
            <Select
              aria-label="Filter by group type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              options={TYPE_FILTER_OPTIONS}
              className="lg:w-40"
            />
            <Select
              aria-label="Filter by group status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              options={STATUS_FILTER_OPTIONS}
              className="lg:w-40"
            />
            <div className="relative flex items-center gap-1.5">
              <ArrowUpDown
                className="hidden h-4 w-4 shrink-0 text-ink-secondary lg:block"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <Select
                aria-label="Sort chit groups"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                options={SORT_OPTIONS}
                className="lg:w-48"
              />
            </div>
          </div>
        </div>

        {filteredGroups.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={Layers}
              title="No chit groups found"
              description={
                hasActiveFilters
                  ? 'No chit groups matched your current search or filter settings.'
                  : 'Create a Friendship Chit or Auction Chit group to begin.'
              }
              action={
                hasActiveFilters ? (
                  <Button variant="secondary" onClick={resetFilters}>
                    Reset filters
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    leftIcon={Plus}
                    onClick={() => {
                      setEditingGroup(null);
                      setWizardOpen(true);
                    }}
                  >
                    Create chit group
                  </Button>
                )
              }
            />
          </div>
        ) : (
          <>
            <DataTable
              columns={columns}
              data={paginatedGroups}
              onRowClick={(row) => setSelectedGroupId(row.id)}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3 text-xs text-ink-secondary">
              <span className="tabular-nums">
                Showing {(safePage - 1) * PAGE_SIZE + 1}–
                {Math.min(safePage * PAGE_SIZE, filteredGroups.length)} of {filteredGroups.length}{' '}
                {filteredGroups.length === 1 ? 'group' : 'groups'}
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

      <GroupWizardModal
        open={wizardOpen}
        onClose={() => {
          setWizardOpen(false);
          setEditingGroup(null);
        }}
        group={editingGroup}
        initialAssignedIds={editingAssignedIds}
        existingGroups={groups}
        members={members}
        onSave={handleSaveWizard}
      />
    </div>
  );
}
