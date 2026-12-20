import { Button, Drawer, StatusBadge } from '../ui';
import { formatCurrency, formatDate } from '../../utils/formatters';

export function TransactionDetailDrawer({
  open,
  onClose,
  transaction,
  allocations = [],
  schedules = [],
  onRecordFollowUp,
}) {
  if (!transaction) return null;

  const linkedAllocations = allocations.filter(
    (item) => item.transactionId === transaction.id
  );

  const matchingSchedule = schedules.find(
    (s) =>
      s.memberId === transaction.memberId &&
      s.groupId === transaction.groupId &&
      s.cycleNumber === transaction.cycleNumber
  );

  const remainingOnSchedule = matchingSchedule
    ? Math.max(0, matchingSchedule.expectedAmount - matchingSchedule.allocatedAmount)
    : 0;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={transaction.receiptNumber}
      subtitle={`${transaction.memberName} · ${transaction.groupName}`}
      footer={
        <>
          {remainingOnSchedule > 0 && matchingSchedule ? (
            <Button
              variant="primary"
              onClick={() => {
                onClose();
                onRecordFollowUp?.(matchingSchedule.id);
              }}
            >
              Record remaining ({formatCurrency(remainingOnSchedule)})
            </Button>
          ) : null}
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="flex items-center justify-between rounded-card border border-border bg-canvas p-4">
          <div>
            <p className="text-xs font-medium text-ink-secondary">Amount received</p>
            <p className="mt-1 text-2xl font-semibold text-ink-primary tabular-nums">
              {formatCurrency(transaction.amount)}
            </p>
          </div>
          <StatusBadge status={transaction.status} />
        </div>

        <div>
          <h3 className="text-xs font-semibold text-ink-secondary">Payment transaction</h3>
          <dl className="mt-2 divide-y divide-border rounded-card border border-border bg-surface text-sm">
            <div className="flex items-center justify-between px-4 py-2.5">
              <dt className="text-ink-secondary">Transaction ID</dt>
              <dd className="font-mono text-xs text-ink-primary">{transaction.id}</dd>
            </div>
            <div className="flex items-center justify-between px-4 py-2.5">
              <dt className="text-ink-secondary">Received date</dt>
              <dd className="text-ink-primary">{formatDate(transaction.receivedAt)}</dd>
            </div>
            <div className="flex items-center justify-between px-4 py-2.5">
              <dt className="text-ink-secondary">Method</dt>
              <dd className="text-ink-primary">{transaction.paymentMethod}</dd>
            </div>
            <div className="flex items-center justify-between px-4 py-2.5">
              <dt className="text-ink-secondary">Reference</dt>
              <dd className="font-mono text-xs text-ink-primary">{transaction.referenceNumber}</dd>
            </div>
            <div className="flex items-center justify-between px-4 py-2.5">
              <dt className="text-ink-secondary">Cycle</dt>
              <dd className="text-ink-primary tabular-nums">Cycle {transaction.cycleNumber}</dd>
            </div>
          </dl>
        </div>

        <div>
          <h3 className="text-xs font-semibold text-ink-secondary">
            Payment allocations ({linkedAllocations.length})
          </h3>
          {linkedAllocations.length === 0 ? (
            <p className="mt-2 rounded-card border border-border bg-canvas px-4 py-3 text-xs text-ink-secondary">
              Batch settlement across enrolled slots ({formatCurrency(transaction.amount)}).
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-border rounded-card border border-border bg-surface">
              {linkedAllocations.map((alc) => (
                <li key={alc.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                  <div>
                    <p className="font-medium text-ink-primary">
                      {alc.groupName} · Cycle {alc.cycleNumber}
                    </p>
                    <p className="font-mono text-xs text-ink-secondary">
                      {alc.id} → {alc.scheduleId}
                    </p>
                  </div>
                  <span className="font-semibold text-ink-primary tabular-nums">
                    {formatCurrency(alc.allocatedAmount)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {transaction.notes ? (
          <div>
            <h3 className="text-xs font-semibold text-ink-secondary">Notes</h3>
            <p className="mt-1.5 rounded-control border border-border bg-canvas px-3.5 py-2.5 text-[13px] leading-5 text-ink-primary">
              {transaction.notes}
            </p>
          </div>
        ) : null}

        <div className="rounded-control border border-border bg-canvas px-3.5 py-2.5 text-xs leading-5 text-ink-secondary">
          Financial transactions are immutable. Corrections in Phase 6+ use compensating reversal
          entries linked to {transaction.id}.
        </div>
      </div>
    </Drawer>
  );
}
