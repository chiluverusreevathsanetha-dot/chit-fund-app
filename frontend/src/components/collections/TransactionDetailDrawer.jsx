import { Printer, RotateCcw } from 'lucide-react';
import { Button, Drawer, StatusBadge } from '../ui';
import { formatCurrency, formatDate } from '../../utils/formatters';

export function TransactionDetailDrawer({
  open,
  onClose,
  transaction,
  transactions = [],
  allocations = [],
  obligations = [],
  auditLogs = [],
  onRecordFollowUp,
  onOpenReceipt,
  onOpenReversal,
}) {
  if (!transaction) return null;

  const linkedAllocations = allocations.filter(
    (item) => item.transactionId === transaction.id
  );

  const reversalTxn =
    transaction.transactionType === 'receipt'
      ? transactions.find(
          (t) => t.transactionType === 'reversal' && t.reversedTransactionId === transaction.id
        )
      : null;

  const isReversed = Boolean(reversalTxn) || transaction.transactionType === 'reversal';

  const originalTxn =
    transaction.transactionType === 'reversal'
      ? transactions.find((t) => t.id === transaction.reversedTransactionId)
      : null;

  const obMap = new Map(obligations.map((o) => [o.id, o]));

  const relatedAuditLogs = auditLogs.filter(
    (log) =>
      log.entityId === transaction.id ||
      (log.relatedIds || []).includes(transaction.id) ||
      (reversalTxn &&
        (log.entityId === reversalTxn.id || (log.relatedIds || []).includes(reversalTxn.id)))
  );

  // Find first related obligation with remaining balance for quick follow-up
  const openLinkedOb = linkedAllocations
    .map((a) => obMap.get(a.obligationId || a.scheduleId))
    .find((ob) => ob && ob.remainingBalance > 0);

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={transaction.receiptNumber}
      subtitle={`${transaction.memberName} · ${transaction.groupName}`}
      width="lg"
      footer={
        <>
          {transaction.transactionType === 'receipt' ? (
            <Button
              variant="secondary"
              leftIcon={Printer}
              onClick={() => {
                onClose();
                onOpenReceipt?.(transaction);
              }}
            >
              View receipt
            </Button>
          ) : null}

          {transaction.transactionType === 'receipt' && !reversalTxn && onOpenReversal ? (
            <Button
              variant="danger"
              leftIcon={RotateCcw}
              onClick={() => {
                onClose();
                onOpenReversal(transaction);
              }}
            >
              Reverse payment
            </Button>
          ) : null}

          {openLinkedOb && onRecordFollowUp ? (
            <Button
              variant="primary"
              onClick={() => {
                onClose();
                onRecordFollowUp(openLinkedOb.id);
              }}
            >
              Record remaining ({formatCurrency(openLinkedOb.remainingBalance)})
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
            <p className="text-xs font-medium text-ink-secondary">
              {transaction.transactionType === 'reversal'
                ? 'Compensating reversal amount'
                : 'Amount received'}
            </p>
            <p className="mt-1 text-2xl font-semibold text-ink-primary tabular-nums">
              {transaction.transactionType === 'reversal' ? '-' : ''}
              {formatCurrency(transaction.amount)}
            </p>
          </div>
          <StatusBadge status={isReversed ? 'reversed' : transaction.status} />
        </div>

        {reversalTxn ? (
          <div className="rounded-card border border-[#F6D0D0] bg-status-danger-bg p-3.5 text-xs text-[#B33939]">
            <p className="font-semibold">
              Reversed by {reversalTxn.receiptNumber} ({reversalTxn.id})
            </p>
            <p className="mt-1">Reason: {reversalTxn.reason}</p>
            <p className="mt-0.5 text-[11px]">
              Recorded on {formatDate(reversalTxn.recordedAt)} by {reversalTxn.recordedBy}
            </p>
          </div>
        ) : null}

        {originalTxn ? (
          <div className="rounded-card border border-border bg-canvas p-3.5 text-xs">
            <p className="font-semibold text-ink-primary">
              Compensating reversal for {originalTxn.receiptNumber} ({originalTxn.id})
            </p>
            <p className="mt-1 text-ink-secondary">Reason: {transaction.reason}</p>
          </div>
        ) : null}

        <div>
          <h3 className="text-xs font-semibold text-ink-secondary">Payment transaction</h3>
          <dl className="mt-2 divide-y divide-border rounded-card border border-border bg-surface text-sm">
            <div className="flex items-center justify-between px-4 py-2.5">
              <dt className="text-ink-secondary">Transaction ID</dt>
              <dd className="font-mono text-xs text-ink-primary">{transaction.id}</dd>
            </div>
            <div className="flex items-center justify-between px-4 py-2.5">
              <dt className="text-ink-secondary">Payment date</dt>
              <dd className="text-ink-primary">
                {formatDate(transaction.paymentDate || transaction.receivedAt)}
              </dd>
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
              <dt className="text-ink-secondary">Recorded by</dt>
              <dd className="text-ink-primary">{transaction.recordedBy || 'Organizer Admin'}</dd>
            </div>
            {transaction.idempotencyKey ? (
              <div className="flex items-center justify-between px-4 py-2.5">
                <dt className="text-ink-secondary">Idempotency key</dt>
                <dd className="font-mono text-[11px] text-ink-secondary">
                  {transaction.idempotencyKey}
                </dd>
              </div>
            ) : null}
          </dl>
        </div>

        <div>
          <h3 className="text-xs font-semibold text-ink-secondary">
            Payment allocations ({linkedAllocations.length})
          </h3>
          {linkedAllocations.length === 0 ? (
            <p className="mt-2 rounded-card border border-border bg-canvas px-4 py-3 text-xs text-ink-secondary">
              No allocation rows linked to this entry.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-border rounded-card border border-border bg-surface">
              {linkedAllocations.map((alc) => {
                const obId = alc.obligationId || alc.scheduleId;
                const ob = obMap.get(obId);
                return (
                  <li key={alc.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                    <div>
                      <p className="font-medium text-ink-primary">
                        {alc.groupName}
                        {alc.cycleNumber ? ` · Cycle ${alc.cycleNumber}` : ' · Initial payment'}
                      </p>
                      <p className="font-mono text-xs text-ink-secondary">
                        {alc.id} → {obId}
                        {ob ? ` (Rem ${formatCurrency(ob.remainingBalance)})` : ''}
                      </p>
                    </div>
                    <span className="font-semibold text-ink-primary tabular-nums">
                      {alc.allocatedAmount < 0 ? '-' : ''}
                      {formatCurrency(Math.abs(alc.allocatedAmount))}
                    </span>
                  </li>
                );
              })}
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

        {relatedAuditLogs.length > 0 ? (
          <div>
            <h3 className="text-xs font-semibold text-ink-secondary">
              Audit trail ({relatedAuditLogs.length})
            </h3>
            <ul className="mt-2 divide-y divide-border rounded-card border border-border bg-surface text-xs">
              {relatedAuditLogs.map((log) => (
                <li key={log.id} className="px-4 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-ink-primary">{log.action}</span>
                    <span className="font-mono text-[11px] text-ink-secondary">{log.id}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-ink-secondary">
                    {log.actor} · {formatDate(log.timestamp)}
                    {log.reason ? ` · Reason: ${log.reason}` : ''}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="rounded-control border border-border bg-canvas px-3.5 py-2.5 text-xs leading-5 text-ink-secondary">
          Financial records are append-only and never silently deleted or overwritten.
        </div>
      </div>
    </Drawer>
  );
}
