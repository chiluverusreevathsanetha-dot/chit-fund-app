import { ArrowUpRight, Clock, Layers, MapPin, Phone, StickyNote } from 'lucide-react';
import { Button, Drawer, StatusBadge } from '../ui';
import { formatCurrency, formatDate, formatRelativeTime } from '../../utils/formatters';

export function MemberDetailDrawer({
  open,
  onClose,
  member,
  memberGroups = [],
  memberTransactions = [],
  memberSchedules = [],
  isReversed,
  onEdit,
  onToggleStatus,
  onOpenGroup,
}) {
  if (!member) return null;

  const isDeactivating = member.status === 'active';
  const totalOpenBalance = memberSchedules.reduce(
    (sum, s) => sum + (s.remainingBalance ?? Math.max(0, s.expectedAmount - (s.allocatedAmount || 0))),
    0
  );

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={member.fullName}
      subtitle={`${member.id} · Joined ${formatDate(member.joinDate)}`}
      width="lg"
      footer={
        <>
          <Button
            variant={isDeactivating ? 'ghost' : 'secondary'}
            onClick={() => onToggleStatus?.(member)}
          >
            {isDeactivating ? 'Deactivate' : 'Reactivate'}
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              onClose();
              onEdit?.(member);
            }}
          >
            Edit profile
          </Button>
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </>
      }
    >
      <div className="space-y-6">
        {/* Status & Summary Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-canvas p-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-ink-secondary">Membership status</p>
            <StatusBadge status={member.status} />
          </div>
          <div className="text-right">
            <p className="text-xs font-medium text-ink-secondary">Active groups</p>
            <p className="mt-0.5 text-lg font-semibold text-ink-primary tabular-nums">
              {memberGroups.length}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs font-medium text-ink-secondary">Current open dues</p>
            <p className="mt-0.5 text-lg font-semibold text-ink-primary tabular-nums">
              {formatCurrency(totalOpenBalance)}
            </p>
          </div>
        </div>

        {/* Personal Details */}
        <div>
          <h3 className="text-xs font-semibold text-ink-secondary">Personal & contact details</h3>
          <dl className="mt-2 divide-y divide-border rounded-card border border-border bg-surface text-sm">
            <div className="flex items-start justify-between gap-4 px-4 py-2.5">
              <dt className="flex items-center gap-2 text-ink-secondary">
                <Phone className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                Primary phone
              </dt>
              <dd className="font-mono text-xs font-medium text-ink-primary">{member.phone}</dd>
            </div>
            <div className="flex items-start justify-between gap-4 px-4 py-2.5">
              <dt className="text-ink-secondary">Alternate phone</dt>
              <dd className="font-mono text-xs text-ink-primary">
                {member.alternatePhone || '—'}
              </dd>
            </div>
            <div className="flex items-start justify-between gap-4 px-4 py-2.5">
              <dt className="flex shrink-0 items-center gap-2 text-ink-secondary">
                <MapPin className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                Address
              </dt>
              <dd className="text-right text-[13px] text-ink-primary">
                {member.address || 'No address recorded'}
              </dd>
            </div>
            <div className="flex items-start justify-between gap-4 px-4 py-2.5">
              <dt className="flex shrink-0 items-center gap-2 text-ink-secondary">
                <StickyNote className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                Notes
              </dt>
              <dd className="text-right text-[13px] text-ink-primary">
                {member.notes || '—'}
              </dd>
            </div>
          </dl>
        </div>

        {/* Participating Chit Groups */}
        <div>
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-ink-secondary">
              Participating chit groups ({memberGroups.length})
            </h3>
          </div>

          {memberGroups.length === 0 ? (
            <div className="mt-2 rounded-card border border-dashed border-border bg-canvas px-4 py-5 text-center text-xs text-ink-secondary">
              Not assigned to any chit group yet. Assign from Chit Groups directory or group wizard.
            </div>
          ) : (
            <ul className="mt-2 space-y-2.5">
              {memberGroups.map(({ group, enrollment }) => (
                <li
                  key={enrollment.id}
                  className="rounded-card border border-border bg-surface p-3.5 shadow-card"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Layers className="h-4 w-4 shrink-0 text-ink-secondary" strokeWidth={1.5} />
                        <p className="truncate text-sm font-semibold text-ink-primary">
                          {group.name}
                        </p>
                      </div>
                      <p className="mt-1 text-xs text-ink-secondary">
                        {group.type} Chit · Cycle {group.currentCycle} of {group.totalCycles} · Enrolled{' '}
                        {formatDate(enrollment.joinedAt)}
                      </p>
                    </div>
                    <StatusBadge status={group.status} />
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-border pt-2.5 text-xs">
                    <span className="text-ink-secondary">
                      Monthly installment:{' '}
                      <strong className="font-semibold text-ink-primary tabular-nums">
                        {formatCurrency(group.monthlyInstallment)}
                      </strong>
                    </span>
                    {onOpenGroup ? (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenGroup(group);
                        }}
                        className="inline-flex items-center gap-1 font-medium text-brand hover:underline"
                      >
                        View group
                        <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Relevant Payment History (Phase 4/6 Placeholder + Live Linked Records) */}
        <div>
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-ink-secondary">
              Payment history ({memberTransactions.length})
            </h3>
            <span className="text-[11px] text-ink-secondary">Full statement in Phase 4 & 6</span>
          </div>

          {memberTransactions.length === 0 ? (
            <div className="mt-2 rounded-card border border-border bg-canvas px-4 py-3 text-xs text-ink-secondary">
              No payment receipts recorded yet for this member in the current cycle.
            </div>
          ) : (
            <ul className="mt-2 divide-y divide-border rounded-card border border-border bg-surface">
              {memberTransactions.map((txn) => (
                <li key={txn.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="font-mono font-medium text-ink-primary">{txn.receiptNumber}</p>
                    <p className="truncate text-ink-secondary">
                      {txn.groupName}
                      {txn.cycleNumber ? ` · Cycle ${txn.cycleNumber}` : ' · Initial payment'} ·{' '}
                      {formatDate(txn.paymentDate || txn.receivedAt)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2.5">
                    <span className="font-semibold text-ink-primary tabular-nums">
                      {txn.transactionType === 'reversal' ? '-' : ''}
                      {formatCurrency(txn.amount)}
                    </span>
                    <StatusBadge
                      status={
                        txn.transactionType === 'reversal' || isReversed?.(txn.id)
                          ? 'reversed'
                          : txn.status
                      }
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Activity History */}
        <div>
          <h3 className="text-xs font-semibold text-ink-secondary">Member activity history</h3>
          <ul className="mt-2 divide-y divide-border rounded-card border border-border bg-surface">
            {(member.activityHistory || []).length === 0 ? (
              <li className="px-4 py-3 text-xs text-ink-secondary">No activity recorded.</li>
            ) : (
              member.activityHistory.map((item) => (
                <li key={item.id} className="flex items-start gap-2.5 px-4 py-2.5 text-xs">
                  <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-secondary" strokeWidth={1.5} />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-ink-primary">{item.title}</p>
                    <p className="mt-0.5 text-[11px] text-ink-secondary">
                      {formatDate(item.timestamp)} · {formatRelativeTime(item.timestamp)}
                    </p>
                  </div>
                </li>
              ))
            )}
          </ul>
        </div>
      </div>
    </Drawer>
  );
}
