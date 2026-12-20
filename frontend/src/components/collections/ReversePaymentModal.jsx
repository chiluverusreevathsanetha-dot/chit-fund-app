import { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button, Modal, useToast } from '../ui';
import { formatCurrency, formatDate } from '../../utils/formatters';

export function ReversePaymentModal({
  open,
  onClose,
  transaction,
  allocations = [],
  obligations = [],
  onConfirmReversal,
}) {
  const { addToast } = useToast();
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setReason('');
    setError('');
    setSubmitting(false);
  }, [open, transaction]);

  if (!transaction) return null;

  const linkedAllocations = allocations.filter(
    (a) => a.transactionId === transaction.id && a.allocationType !== 'reversal'
  );
  const obMap = new Map(obligations.map((o) => [o.id, o]));

  function handleSubmit(event) {
    event.preventDefault();
    if (reason.trim().length < 5) {
      setError('Enter a specific reversal reason (at least 5 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const res = onConfirmReversal({
        transactionId: transaction.id,
        reason,
      });
      addToast({
        title: `Compensating reversal created (${res.reversalTransaction.receiptNumber})`,
        description: `${formatCurrency(
          transaction.amount
        )} reversed; affected obligation balances recalculated.`,
        variant: 'warning',
      });
      onClose();
    } catch (err) {
      setError(err.message || 'Unable to process reversal.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Reverse payment · ${transaction.receiptNumber}`}
      description={`${transaction.memberName} · ${formatCurrency(transaction.amount)}`}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="reverse-payment-form"
            variant="danger"
            loading={submitting}
          >
            Create compensating reversal
          </Button>
        </>
      }
    >
      <form id="reverse-payment-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-start gap-2.5 rounded-control border border-[#F3DFB5] bg-status-warning-bg px-3.5 py-2.5 text-xs text-[#8F6210]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
          <p className="leading-4">
            Financial history is immutable. Original transaction{' '}
            <span className="font-mono font-semibold">{transaction.id}</span> and its allocations
            are preserved untouched. This creates a separate compensating reversal entry and
            restores remaining balances on the linked obligation(s).
          </p>
        </div>

        <div className="rounded-card border border-border bg-canvas p-3.5 text-xs">
          <div className="flex justify-between">
            <span className="text-ink-secondary">Original payment date</span>
            <span className="font-medium text-ink-primary">
              {formatDate(transaction.paymentDate || transaction.receivedAt)}
            </span>
          </div>
          <div className="mt-1.5 flex justify-between">
            <span className="text-ink-secondary">Method & reference</span>
            <span className="font-mono text-ink-primary">
              {transaction.paymentMethod} · {transaction.referenceNumber}
            </span>
          </div>
          <div className="mt-2.5 border-t border-border pt-2.5">
            <p className="font-semibold text-ink-primary">Affected obligations</p>
            <ul className="mt-1.5 space-y-1">
              {linkedAllocations.map((alc) => {
                const ob = obMap.get(alc.obligationId || alc.scheduleId);
                return (
                  <li key={alc.id} className="flex justify-between">
                    <span className="text-ink-secondary">
                      {alc.obligationId || alc.scheduleId} ({alc.groupName})
                    </span>
                    <span className="font-semibold text-status-danger tabular-nums">
                      +{formatCurrency(alc.allocatedAmount)} restored
                      {ob ? ` (new due ${formatCurrency(ob.remainingBalance + alc.allocatedAmount)})` : ''}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="reversal-reason" className="text-[13px] font-medium text-ink-primary">
            Reversal reason <span className="text-status-danger">*</span>
          </label>
          <textarea
            id="reversal-reason"
            rows={3}
            required
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setError('');
            }}
            placeholder="e.g. Cheque returned unpaid / UPI transfer reversed by bank / wrong member selected"
            className="w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
          />
          {error ? <p className="text-xs font-medium text-status-danger">{error}</p> : null}
        </div>
      </form>
    </Modal>
  );
}
