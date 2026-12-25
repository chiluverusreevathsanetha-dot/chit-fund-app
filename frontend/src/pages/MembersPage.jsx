import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Eye,
  MoreHorizontal,
  Plus,
  Search,
  UserCheck,
  UserMinus,
  Users,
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
  useToast,
} from '../components/ui';
import { MemberFormModal } from '../components/members/MemberFormModal';
import { DeactivateMemberModal } from '../components/members/DeactivateMemberModal';
import { MemberDetailDrawer } from '../components/members/MemberDetailDrawer';
import { useDashboardData } from '../data/DashboardContext';
import { formatDate } from '../utils/formatters';

const PAGE_SIZE = 8;

const STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'active', label: 'Active only' },
  { value: 'inactive', label: 'Inactive only' },
];

const SORT_OPTIONS = [
  { value: 'name_asc', label: 'Name (A–Z)' },
  { value: 'name_desc', label: 'Name (Z–A)' },
  { value: 'join_desc', label: 'Newest joined' },
  { value: 'groups_desc', label: 'Most active groups' },
];

export function MembersPage({
  selectedSearchItem,
  onClearSearchSelection,
  initialMemberId,
  onClearInitialMemberId,
  onOpenGroupById,
}) {
  const navigate = useNavigate();
  const { addToast } = useToast();
  const {
    members,
    memberMetrics,
    groups,
    enrollments,
    transactions,
    allObligations,
    isReversed,
    createMember,
    updateMember,
    toggleMemberStatus,
  } = useDashboardData();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [groupFilter, setGroupFilter] = useState('all');
  const [sortBy, setSortBy] = useState('name_asc');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editingMember, setEditingMember] = useState(null);
  const [detailMemberId, setDetailMemberId] = useState(null);
  const [toggleTarget, setToggleTarget] = useState(null);

  // Map memberId -> array of { group, enrollment }
  const memberGroupsMap = useMemo(() => {
    const map = new Map();
    members.forEach((m) => map.set(m.id, []));

    enrollments.forEach((enr) => {
      if (enr.status !== 'active') return;
      const grp = groups.find((g) => g.id === enr.groupId);
      if (!grp) return;
      const list = map.get(enr.memberId) || [];
      list.push({ group: grp, enrollment: enr });
      map.set(enr.memberId, list);
    });

    return map;
  }, [enrollments, groups, members]);

  useEffect(() => {
    if (selectedSearchItem?.type === 'member' && selectedSearchItem.payload?.id) {
      setDetailMemberId(selectedSearchItem.payload.id);
      onClearSearchSelection?.();
    }
  }, [onClearSearchSelection, selectedSearchItem]);

  useEffect(() => {
    if (initialMemberId) {
      setDetailMemberId(initialMemberId);
      onClearInitialMemberId?.();
    }
  }, [initialMemberId, onClearInitialMemberId]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, statusFilter, groupFilter, sortBy]);

  const groupFilterOptions = useMemo(
    () => [
      { value: 'all', label: 'All groups' },
      { value: 'multi', label: 'Multiple groups (2+)' },
      { value: 'unassigned', label: 'Unassigned (0)' },
      ...groups.map((g) => ({ value: g.id, label: `In ${g.name}` })),
    ],
    [groups]
  );

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');

    const list = members.filter((m) => {
      if (statusFilter !== 'all' && m.status !== statusFilter) {
        return false;
      }

      const enrolledList = memberGroupsMap.get(m.id) || [];
      if (groupFilter === 'multi' && enrolledList.length < 2) {
        return false;
      }
      if (groupFilter === 'unassigned' && enrolledList.length > 0) {
        return false;
      }
      if (
        groupFilter !== 'all' &&
        groupFilter !== 'multi' &&
        groupFilter !== 'unassigned' &&
        !enrolledList.some((item) => item.group.id === groupFilter)
      ) {
        return false;
      }

      if (q) {
        const hay = `${m.id} ${m.fullName} ${m.phone} ${m.alternatePhone || ''} ${
          m.address || ''
        }`.toLowerCase();
        const phoneDigits = `${m.phone || ''} ${m.alternatePhone || ''}`.replace(/\D/g, '');
        const textMatch = hay.includes(q);
        const digitMatch = qDigits.length >= 2 && phoneDigits.includes(qDigits);
        if (!textMatch && !digitMatch) return false;
      }

      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'name_asc') return a.fullName.localeCompare(b.fullName);
      if (sortBy === 'name_desc') return b.fullName.localeCompare(a.fullName);
      if (sortBy === 'join_desc') {
        return new Date(b.joinDate).getTime() - new Date(a.joinDate).getTime();
      }
      if (sortBy === 'groups_desc') {
        const countA = (memberGroupsMap.get(a.id) || []).length;
        const countB = (memberGroupsMap.get(b.id) || []).length;
        return countB - countA || a.fullName.localeCompare(b.fullName);
      }
      return 0;
    });
  }, [groupFilter, memberGroupsMap, members, searchQuery, sortBy, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredMembers.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedMembers = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredMembers.slice(start, start + PAGE_SIZE);
  }, [filteredMembers, safePage]);

  const detailMember = useMemo(
    () => members.find((m) => m.id === detailMemberId) || null,
    [detailMemberId, members]
  );

  function handleSaveMember(form) {
    if (editingMember) {
      return updateMember(editingMember.id, form);
    }
    return createMember(form);
  }

  function handleConfirmToggleStatus(member) {
    const nextStatus = member.status === 'active' ? 'inactive' : 'active';
    toggleMemberStatus(member.id, nextStatus);
    addToast({
      title:
        nextStatus === 'inactive'
          ? `Member deactivated (${member.id})`
          : `Member reactivated (${member.id})`,
      description:
        nextStatus === 'inactive'
          ? `${member.fullName} marked inactive. Historical payments and group records remain intact.`
          : `${member.fullName} is now active and eligible for group assignments.`,
      variant: nextStatus === 'inactive' ? 'warning' : 'success',
    });
  }

  function resetFilters() {
    setSearchQuery('');
    setStatusFilter('all');
    setGroupFilter('all');
    setSortBy('name_asc');
  }

  const columns = [
    {
      key: 'id',
      header: 'Member ID',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <span className="font-mono text-xs font-medium text-ink-primary">{row.id}</span>
      ),
    },
    {
      key: 'fullName',
      header: 'Member',
      render: (row) => (
        <div className="max-w-[240px]">
          <p className="truncate font-medium text-ink-primary">{row.fullName}</p>
          <p className="truncate text-xs text-ink-secondary">
            {row.address || 'No address recorded'}
          </p>
        </div>
      ),
    },
    {
      key: 'phone',
      header: 'Contact',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-medium text-ink-primary">{row.phone}</p>
          {row.alternatePhone ? (
            <p className="font-mono text-[11px] text-ink-secondary">{row.alternatePhone}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'joinDate',
      header: 'Joined',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <span className="text-ink-secondary">{formatDate(row.joinDate)}</span>
      ),
    },
    {
      key: 'groups',
      header: 'Active groups',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (row) => {
        const enrolled = memberGroupsMap.get(row.id) || [];
        return (
          <span className="font-mono text-xs font-medium text-ink-primary tabular-nums">
            {enrolled.length} {enrolled.length === 1 ? 'group' : 'groups'}
          </span>
        );
      },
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
          widthClass="w-48"
          trigger={
            <button
              type="button"
              aria-label={`Actions for ${row.fullName}`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-control border border-transparent text-ink-secondary transition-colors hover:border-border hover:bg-canvas hover:text-ink-primary"
            >
              <MoreHorizontal className="h-4 w-4" strokeWidth={1.5} />
            </button>
          }
          items={[
            {
              key: 'view',
              label: 'View profile',
              icon: Eye,
              onClick: () => setDetailMemberId(row.id),
            },
            {
              key: 'edit',
              label: 'Edit member',
              icon: Edit3,
              onClick: () => {
                setEditingMember(row);
                setFormOpen(true);
              },
            },
            { type: 'divider' },
            {
              key: 'toggle',
              label: row.status === 'active' ? 'Deactivate' : 'Reactivate',
              icon: row.status === 'active' ? UserMinus : UserCheck,
              variant: row.status === 'active' ? 'danger' : 'default',
              onClick: () => setToggleTarget(row),
            },
          ]}
        />
      ),
    },
  ];

  const hasActiveFilters =
    searchQuery.trim() !== '' || statusFilter !== 'all' || groupFilter !== 'all';

  return (
    <div className="space-y-6">
      {/* Page Title & Primary Action */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink-primary">
            Member directory
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Manage verified member contacts, status, and multi-group chit participations
          </p>
        </div>

        <Button
          variant="primary"
          leftIcon={Plus}
          onClick={() => {
            setEditingMember(null);
            setFormOpen(true);
          }}
        >
          Add member
        </Button>
      </div>

      {/* Four Summary Metric Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Total members"
          value={String(memberMetrics.total)}
          comparison="Registered in directory"
          tone="neutral"
        />
        <MetricCard
          label="Active members"
          value={String(memberMetrics.active)}
          comparison="Eligible for chit enrollment"
          tone="success"
        />
        <MetricCard
          label="Inactive members"
          value={String(memberMetrics.inactive)}
          comparison="History preserved"
          tone="neutral"
        />
        <MetricCard
          label="Multi-group members"
          value={String(memberMetrics.multiGroup)}
          comparison="Enrolled in 2 or more groups"
          tone="neutral"
        />
      </div>

      {/* Directory Table Card */}
      <Card>
        <CardHeader
          action={
            <span className="font-mono text-xs text-ink-secondary tabular-nums">
              {filteredMembers.length} {filteredMembers.length === 1 ? 'member' : 'members'}
            </span>
          }
        >
          <CardTitle>All members</CardTitle>
          <CardDescription>
            Click any member row to inspect group enrollments, balances, and activity history
          </CardDescription>
        </CardHeader>

        {/* Search, Filter & Sort Controls */}
        <div className="flex flex-col gap-3 border-b border-border bg-[#FAFBFD] px-5 py-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-secondary"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <input
              id="member-directory-search"
              name="memberSearch"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, phone, or ID"
              aria-label="Search members by name, phone, or ID"
              className="h-9 w-full rounded-control border border-border bg-surface pl-9 pr-3 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:flex lg:items-center">
            <Select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              options={STATUS_FILTER_OPTIONS}
              className="lg:w-40"
            />
            <Select
              aria-label="Filter by group membership"
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              options={groupFilterOptions}
              className="lg:w-52"
            />
            <div className="relative flex w-full items-center gap-1.5 lg:w-auto">
              <ArrowUpDown
                className="hidden h-4 w-4 shrink-0 text-ink-secondary lg:block"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <Select
                aria-label="Sort members"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                options={SORT_OPTIONS}
                containerClassName="w-full lg:w-44"
              />
            </div>
          </div>
        </div>

        {filteredMembers.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={Users}
              title="No matching members"
              description={
                hasActiveFilters
                  ? 'No members matched your current search or filter criteria.'
                  : 'Add your first chit fund member to get started.'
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
                      setEditingMember(null);
                      setFormOpen(true);
                    }}
                  >
                    Add member
                  </Button>
                )
              }
            />
          </div>
        ) : (
          <>
            <DataTable
              columns={columns}
              data={paginatedMembers}
              selectedId={detailMemberId}
              onRowClick={(row) => setDetailMemberId(row.id)}
            />

            {/* Pagination Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3 text-xs text-ink-secondary">
              <span className="tabular-nums">
                Showing {(safePage - 1) * PAGE_SIZE + 1}–
                {Math.min(safePage * PAGE_SIZE, filteredMembers.length)} of{' '}
                {filteredMembers.length}{' '}
                {filteredMembers.length === 1 ? 'member' : 'members'}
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

      {/* Modals & Detail Drawer */}
      <MemberFormModal
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingMember(null);
        }}
        member={editingMember}
        existingMembers={members}
        onSave={handleSaveMember}
      />

      <DeactivateMemberModal
        open={Boolean(toggleTarget)}
        onClose={() => setToggleTarget(null)}
        member={toggleTarget}
        activeGroupCount={
          toggleTarget ? (memberGroupsMap.get(toggleTarget.id) || []).length : 0
        }
        onConfirm={handleConfirmToggleStatus}
      />

      <MemberDetailDrawer
        open={Boolean(detailMember)}
        onClose={() => setDetailMemberId(null)}
        member={detailMember}
        memberGroups={detailMember ? memberGroupsMap.get(detailMember.id) || [] : []}
        memberTransactions={
          detailMember
            ? transactions.filter((t) => t.memberId === detailMember.id)
            : []
        }
        memberSchedules={
          detailMember
            ? allObligations.filter((s) => s.memberId === detailMember.id)
            : []
        }
        isReversed={isReversed}
        onEdit={(mem) => {
          setEditingMember(mem);
          setFormOpen(true);
        }}
        onToggleStatus={(mem) => setToggleTarget(mem)}
        onOpenGroup={(grp) => {
          onOpenGroupById?.(grp.id);
          navigate(APP_ROUTES.CHIT_GROUPS);
        }}
      />
    </div>
  );
}
