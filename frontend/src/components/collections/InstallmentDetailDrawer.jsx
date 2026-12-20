import { Plus } from 'lucide-react';
import { Button, Drawer, StatusBadge } from '../ui';
import { ACCOUNTING_TREATMENT_LABELS } from '../../domain/memberGroupValidation';
import { formatCurrency, formatDate } from '../../utils/formatters';

export function InstallmentDetailDrawer({
  open,
  onClose,
  obligation,
  allocations = [],
  transactions = [],
  onRecordPayment,
  onInspectTransaction,
}) {
  if (!obligation) return null;

  const isInitial = obligation.obligationType === 'initial_payment';
  const linkedAllocations = allocations.filter(
    (a) => (a.obligationId || a.scheduleId) === obligation.id
  );
  const txnMap = new Map(transactions.map((t) => [t.id, t]));
  const linkedTxns = Array.from(
    new Set(linkedAllocations.map((a) => a.transactionId))
  )
    .map((id) => txnMap.get(id))
    .filter(Boolean);

  const reversals = linkedTxns.filter((t) => t.transactionType === 'reversal');

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={obligation.id}
      subtitle={`${obligation.memberName} · ${obligation.groupName}`}
      width="lg"
      footer={
        <>
          {obligation.remainingBalance > 0 && onRecordPayment ? (
            <Button
              variant="primary"
              leftIcon={Plus}
              onClick={() => {
                onClose();
                onRecordPayment(obligation.id);
              }}
            >
              Record payment ({formatCurrency(obligation.remainingBalance)})
            </Button>
          ) : null}
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {/* Obligation Balance Summary */}
        <div className="grid grid-cols-3 gap-3 rounded-card border border-border bg-canvas p-4 text-xs">
          <div>
            <p className="text-ink-secondary">Original expected</p>
            <p className="mt-1 text-base font-semibold text-ink-primary tabular-nums">
              {formatCurrency(obligation.expectedAmount)}
            </p>
          </div>
          <div>
            <p className="text-ink-secondary">Valid allocated</p>
            <p className="mt-1 text-base font-semibold text-[#116B49] tabular-nums">
              {formatCurrency(obligation.allocatedAmount)}
            </p>
          </div>
          <div>
            <p className="text-ink-secondary">Remaining balance</p>
            <p className="mt-1 text-base font-semibold text-ink-primary tabular-nums">
              {formatCurrency(obligation.remainingBalance)}
            </p>
          </div>
        </div>

        {/* Metadata */}
        <div>
          <h3 className="text-xs font-semibold text-ink-secondary">Obligation details</h3>
          <dl className="mt-2 divide-y divide-border rounded-card border border-border bg-surface text-sm">
            <div className="flex items-center justify-between px-4 py-2.5">
              <dt className="text-ink-secondary">Obligation type</dt>
              <dd className="font-medium text-ink-primary">
                {isInitial ? 'Initial payment obligation' : `Monthly installment (Cycle ${obligation.cycleNumber})`}
              </dd>
            </div>
            {isInitial ? (
              <div className="flex items-center justify-between px-4 py-2.5">
                <dt className="text-ink-secondary">Accounting treatment</dt>
                <dd className="text-right text-xs font-medium text-ink-primary">
                  {ACCOUNTING_TREATMENT_LABELS[obligation.accountingTreatment] ||
                    obligation.accountingTreatment}
                </dd>
              </div>
            ) : null}
            <div className="flex items-center justify-between px-4 py-2.5">
              <dt className="text-ink-secondary">Due date</dt>
              <dd className="text-ink-primary">{formatDate(obligation.dueDate)}</dd>
            </div>
            <div className="flex items-center justify-between px-4 py-2.5">
              <dt className="text-ink-secondary">Current status</dt>
              <dd>
                <StatusBadge status={obligation.status} />
              </dd>
            </div>
            <div className="flex items-center justify-between px-4 py-2.5">
              <dt className="text-ink-secondary">Created on</dt>
              <dd className="text-ink-secondary">{formatDate(obligation.createdAt)}</dd>
            </div>
          </dl>
        </div>

        {obligation.adjustmentNote || obligation.notes ? (
          <div className="rounded-control border border-[#D3E0FA] bg-brand-subtle px-3.5 py-2.5 text-xs text-[#2452BF]">
            {obligation.adjustmentNote || obligation.notes}
          </div>
        ) : null}

        {/* Allocation Breakdown */}
        <div>
          <h3 className="text-xs font-semibold text-ink-secondary">
            Allocation breakdown ({linkedAllocations.length})
          </h3>
          {linkedAllocations.length === 0 ? (
            <div className="mt-2 rounded-card border border-border bg-canvas px-4 py-3 text-xs text-ink-secondary">
              No payment allocations recorded against this obligation yet.
            </div>
          ) : (
            <ul className="mt-2 divide-y divide-border rounded-card border border-border bg-surface">
              {linkedAllocations.map((alc) => {
                const txn = txnMap.get(alc.transactionId);
                const isRev = alc.allocationType === 'reversal';
                return (
                  <li key={alc.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
                    <div className="min-w-0">
                      <p className="font-mono font-medium text-ink-primary">
                        {txn?.receiptNumber || alc.transactionId} ·{' '}
                        <span className="text-ink-secondary">{alc.id}</span>
                      </p>
                      <p className="text-ink-secondary">
                        {isRev ? 'Compensating reversal' : txn?.paymentMethod || 'Payment'} ·{' '}
                        {formatDate(alc.createdAt)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span
                        className={
                          isRev
                            ? 'font-semibold text-status-danger tabular-nums'
                            : 'font-semibold text-ink-primary tabular-nums'
                        }
                      >
                        {alc.allocatedAmount < 0 ? '-' : ''}
                        {formatCurrency(Math.abs(alc.allocatedAmount))}
                      </span>
                      {txn && onInspectTransaction ? (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onInspectTransaction(txn);
                          }}
                          className="font-medium text-brand hover:underline"
                        >
                          Inspect
                        </button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Reversal History */}
        <div>
          <h3 className="text-xs font-semibold text-ink-secondary">
            Reversal history ({reversals.length})
          </h3>
          {reversals.length === 0 ? (
            <p className="mt-1.5 text-xs text-ink-secondary">
              No compensating reversals linked to this obligation.
            </p>
          ) : (
            <ul className="mt-2 space-y-2">
              {reversals.map((rev) => (
                <li
                  key={rev.id}
                  className="rounded-control border border-[#F6D0D0] bg-status-danger-bg px-3.5 py-2.5 text-xs text-[#B33939]"
                >
                  <p className="font-semibold">
                    {rev.receiptNumber} · -{formatCurrency(rev.amount)}
                  </p>
                  <p className="mt-0.5">{rev.reason}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Drawer>
  );
}
