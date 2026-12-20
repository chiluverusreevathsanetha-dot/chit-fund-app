import { useMemo, useState } from 'react';
import { ArrowLeft, Edit3, Plus, Trash2, Users } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTable,
  EmptyState,
  Select,
  StatusBadge,
  useToast,
} from '../ui';
import {
  ACCOUNTING_TREATMENT_LABELS,
  INITIAL_PAYMENT_DUE_LABELS,
  INITIAL_PAYMENT_MODE_LABELS,
} from '../../domain/memberGroupValidation';
import { formatCurrency, formatDate, formatMonthYear } from '../../utils/formatters';

function formatRuleLabel(val = '') {
  return String(val)
    .replace(/_/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase());
}

export function GroupDetailView({
  group,
  enrolledMembers = [],
  allMembers = [],
  onBack,
  onEdit,
  onAssignMember,
  onRemoveMember,
  onOpenMember,
}) {
  const { addToast } = useToast();
  const [selectedNewMemberId, setSelectedNewMemberId] = useState('');

  const availableMembers = useMemo(() => {
    const enrolledIds = new Set(enrolledMembers.map((e) => e.member.id));
    return allMembers.filter((m) => m.status === 'active' && !enrolledIds.has(m.id));
  }, [allMembers, enrolledMembers]);

  if (!group) return null;

  const isAtCapacity = enrolledMembers.length >= group.memberCount;

  function handleQuickAssign() {
    if (!selectedNewMemberId) return;
    try {
      onAssignMember(group.id, selectedNewMemberId);
      const mem = allMembers.find((m) => m.id === selectedNewMemberId);
      addToast({
        title: 'Member assigned to group',
        description: `${mem?.fullName || selectedNewMemberId} added to ${group.name}.`,
        variant: 'success',
      });
      setSelectedNewMemberId('');
    } catch (err) {
      addToast({
        title: 'Assignment blocked',
        description: err.message,
        variant: 'danger',
      });
    }
  }

  function handleRemove(member) {
    onRemoveMember(group.id, member.id);
    addToast({
      title: 'Member unassigned',
      description: `${member.fullName} removed from ${group.name}.`,
      variant: 'info',
    });
  }

  const memberColumns = [
    {
      key: 'id',
      header: 'Member ID',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <span className="font-mono text-xs font-medium text-ink-primary">{row.member.id}</span>
      ),
    },
    {
      key: 'fullName',
      header: 'Member name',
      render: (row) => (
        <div>
          <button
            type="button"
            onClick={() => onOpenMember?.(row.member)}
            className="text-left font-medium text-brand hover:underline"
          >
            {row.member.fullName}
          </button>
          <p className="font-mono text-xs text-ink-secondary">{row.member.phone}</p>
        </div>
      ),
    },
    {
      key: 'joinedAt',
      header: 'Enrolled on',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <span className="text-ink-secondary">{formatDate(row.enrollment.joinedAt)}</span>
      ),
    },
    {
      key: 'status',
      header: 'Member status',
      cellClassName: 'whitespace-nowrap',
      render: (row) => <StatusBadge status={row.member.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <Button
          size="sm"
          variant="ghost"
          leftIcon={Trash2}
          onClick={() => handleRemove(row.member)}
          className="text-status-danger hover:bg-status-danger-bg hover:text-status-danger"
        >
          Remove
        </Button>
      ),
    },
  ];

  const initCfg = group.initialPaymentConfig || { mode: 'none' };
  const rules = group.rules || {};

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-ink-primary"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
            Back to Chit Groups
          </button>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink-primary">
              {group.name}
            </h1>
            <StatusBadge status={group.status} />
            <span className="rounded-[6px] border border-border bg-surface px-2 py-0.5 text-xs font-medium text-ink-primary">
              {group.type} Chit
            </span>
          </div>
          {group.description ? (
            <p className="text-sm text-ink-secondary">{group.description}</p>
          ) : null}
        </div>

        <Button variant="primary" leftIcon={Edit3} onClick={() => onEdit(group)}>
          Edit group
        </Button>
      </div>

      {/* Overview Financial Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-card border border-border bg-surface p-5 shadow-card">
          <p className="text-[13px] font-medium text-ink-secondary">Total chit amount</p>
          <p className="mt-2 text-2xl font-semibold text-ink-primary tabular-nums">
            {formatCurrency(group.chitAmount)}
          </p>
          <p className="mt-2 text-xs text-ink-secondary">
            {group.totalCycles} monthly cycles
          </p>
        </div>

        <div className="rounded-card border border-border bg-surface p-5 shadow-card">
          <p className="text-[13px] font-medium text-ink-secondary">Monthly installment</p>
          <p className="mt-2 text-2xl font-semibold text-ink-primary tabular-nums">
            {formatCurrency(group.monthlyInstallment)}
          </p>
          <p className="mt-2 text-xs text-ink-secondary">Due on day {group.dueDay} monthly</p>
        </div>

        <div className="rounded-card border border-border bg-surface p-5 shadow-card">
          <p className="text-[13px] font-medium text-ink-secondary">Member capacity</p>
          <p className="mt-2 text-2xl font-semibold text-ink-primary tabular-nums">
            {enrolledMembers.length} / {group.memberCount}
          </p>
          <p className="mt-2 text-xs text-ink-secondary">
            {isAtCapacity
              ? 'Full roster filled'
              : `${group.memberCount - enrolledMembers.length} open seat(s)`}
          </p>
        </div>

        <div className="rounded-card border border-border bg-surface p-5 shadow-card">
          <p className="text-[13px] font-medium text-ink-secondary">Active period</p>
          <p className="mt-2 text-lg font-semibold text-ink-primary">
            {formatMonthYear(group.startMonth)} – {formatMonthYear(group.endMonth)}
          </p>
          <p className="mt-2 text-xs text-ink-secondary tabular-nums">
            Cycle {group.currentCycle} of {group.totalCycles}
          </p>
        </div>
      </div>

      {/* Rules & Initial Payment Config */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{group.type} Chit rules</CardTitle>
            <CardDescription>
              Group-specific terms configured for {group.id}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {group.type === 'Auction' ? (
              <dl className="divide-y divide-border text-sm">
                <div className="flex justify-between gap-4 py-2.5">
                  <dt className="text-ink-secondary">Commission</dt>
                  <dd className="font-medium text-ink-primary tabular-nums">
                    {rules.commissionType === 'flat_per_cycle'
                      ? `${formatCurrency(rules.commissionValue)} / cycle`
                      : `${rules.commissionValue ?? 0}% of chit amount`}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 py-2.5">
                  <dt className="text-ink-secondary">Dividend distribution</dt>
                  <dd className="text-right font-medium text-ink-primary">
                    {formatRuleLabel(rules.dividendDistributionRule)}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 py-2.5">
                  <dt className="text-ink-secondary">Rounding & remainder</dt>
                  <dd className="text-right font-medium text-ink-primary">
                    {formatRuleLabel(rules.roundingRule)} ·{' '}
                    {formatRuleLabel(rules.remainderHandling)}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 py-2.5">
                  <dt className="text-ink-secondary">Winner eligibility</dt>
                  <dd className="text-right font-medium text-ink-primary">
                    {formatRuleLabel(rules.winnerEligibility)}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 py-2.5">
                  <dt className="text-ink-secondary">Cooldown cycles</dt>
                  <dd className="font-medium text-ink-primary tabular-nums">
                    {rules.cooldownCycles ?? 0} cycle(s)
                  </dd>
                </div>
                {rules.deductionsAndAdjustments ? (
                  <div className="py-2.5">
                    <dt className="text-ink-secondary">Deductions & adjustments</dt>
                    <dd className="mt-1 text-xs leading-5 text-ink-primary">
                      {rules.deductionsAndAdjustments}
                    </dd>
                  </div>
                ) : null}
              </dl>
            ) : (
              <dl className="divide-y divide-border text-sm">
                <div className="flex justify-between gap-4 py-2.5">
                  <dt className="text-ink-secondary">Recipient selection</dt>
                  <dd className="text-right font-medium text-ink-primary">
                    {formatRuleLabel(rules.recipientSelectionRule)}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 py-2.5">
                  <dt className="text-ink-secondary">Post-receipt contribution</dt>
                  <dd className="text-right font-medium text-ink-primary">
                    {formatRuleLabel(rules.postReceiptContributionRule)}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 py-2.5">
                  <dt className="text-ink-secondary">Cycle frequency</dt>
                  <dd className="font-medium text-ink-primary">
                    {formatRuleLabel(rules.cycleFrequency || 'monthly')}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 py-2.5">
                  <dt className="text-ink-secondary">Late payment policy</dt>
                  <dd className="text-right font-medium text-ink-primary">
                    {formatRuleLabel(rules.latePaymentPolicy)}
                  </dd>
                </div>
                {rules.agreementNotes ? (
                  <div className="py-2.5">
                    <dt className="text-ink-secondary">Agreement notes</dt>
                    <dd className="mt-1 text-xs leading-5 text-ink-primary">
                      {rules.agreementNotes}
                    </dd>
                  </div>
                ) : null}
              </dl>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Initial payment configuration</CardTitle>
            <CardDescription>
              Upfront deposit / first-installment policy (anti-double-counting enforced)
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="divide-y divide-border text-sm">
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-ink-secondary">Requirement mode</dt>
                <dd className="font-medium text-ink-primary">
                  {INITIAL_PAYMENT_MODE_LABELS[initCfg.mode] || initCfg.mode}
                </dd>
              </div>
              {initCfg.mode !== 'none' ? (
                <>
                  <div className="flex justify-between gap-4 py-2.5">
                    <dt className="text-ink-secondary">Configured amount</dt>
                    <dd className="font-semibold text-ink-primary tabular-nums">
                      {formatCurrency(initCfg.amount)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 py-2.5">
                    <dt className="text-ink-secondary">Due-date rule</dt>
                    <dd className="text-right font-medium text-ink-primary">
                      {INITIAL_PAYMENT_DUE_LABELS[initCfg.dueDateRule] || initCfg.dueDateRule}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 py-2.5">
                    <dt className="text-ink-secondary">Accounting treatment</dt>
                    <dd className="text-right font-medium text-ink-primary">
                      {ACCOUNTING_TREATMENT_LABELS[initCfg.accountingTreatment] ||
                        initCfg.accountingTreatment}
                    </dd>
                  </div>
                </>
              ) : null}
              {initCfg.notes ? (
                <div className="py-2.5">
                  <dt className="text-ink-secondary">Policy notes</dt>
                  <dd className="mt-1 text-xs leading-5 text-ink-primary">{initCfg.notes}</dd>
                </div>
              ) : null}
            </dl>
          </CardContent>
        </Card>
      </div>

      {/* Assigned Members Management */}
      <Card>
        <CardHeader
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Select
                aria-label="Select member to assign"
                value={selectedNewMemberId}
                onChange={(e) => setSelectedNewMemberId(e.target.value)}
                disabled={isAtCapacity || availableMembers.length === 0}
                placeholder={
                  isAtCapacity
                    ? 'Capacity full'
                    : availableMembers.length === 0
                    ? 'All active members assigned'
                    : 'Select active member...'
                }
                options={availableMembers.map((m) => ({
                  value: m.id,
                  label: `${m.fullName} (${m.id})`,
                }))}
                className="w-56"
              />
              <Button
                variant="secondary"
                leftIcon={Plus}
                disabled={!selectedNewMemberId || isAtCapacity}
                onClick={handleQuickAssign}
              >
                Assign member
              </Button>
            </div>
          }
        >
          <CardTitle>
            Assigned members ({enrolledMembers.length} / {group.memberCount})
          </CardTitle>
          <CardDescription>
            Preventing duplicate enrollments while keeping cross-group member views synchronized
          </CardDescription>
        </CardHeader>

        {enrolledMembers.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={Users}
              title="No members assigned yet"
              description="Assign active directory members using the selector above or via Edit group."
            />
          </div>
        ) : (
          <DataTable
            columns={memberColumns}
            data={enrolledMembers}
            keyField="id"
          />
        )}
      </Card>
    </div>
  );
}
