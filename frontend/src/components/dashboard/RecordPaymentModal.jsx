import { useEffect, useMemo, useState } from 'react';
import { Button, Input, Modal, Select, useToast } from '../ui';
import { formatCurrency, formatDate } from '../../utils/formatters';

const PAYMENT_METHODS = [
  { value: 'UPI', label: 'UPI' },
  { value: 'Bank Transfer', label: 'Bank Transfer (NEFT / IMPS)' },
  { value: 'Cash', label: 'Cash' },
  { value: 'Cheque', label: 'Cheque' },
];

export function RecordPaymentModal({
  open,
  onClose,
  openSchedules = [],
  initialScheduleId = '',
  onSubmitPayment,
}) {
  const { addToast } = useToast();
  const [scheduleId, setScheduleId] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState({});

  const selectedSchedule = useMemo(
    () => openSchedules.find((s) => s.id === scheduleId) || null,
    [openSchedules, scheduleId]
  );

  useEffect(() => {
    if (!open) return;
    const defaultId = initialScheduleId || openSchedules[0]?.id || '';
    const defaultSch = openSchedules.find((s) => s.id === defaultId) || null;
    setScheduleId(defaultId);
    setAmount(defaultSch ? String(defaultSch.remainingAmount) : '');
    setPaymentMethod('UPI');
    setReferenceNumber('');
    setNotes('');
    setErrors({});
  }, [open, initialScheduleId, openSchedules]);

  function handleScheduleChange(nextId) {
    setScheduleId(nextId);
    const found = openSchedules.find((s) => s.id === nextId);
    if (found) {
      setAmount(String(found.remainingAmount));
    }
    setErrors((prev) => ({ ...prev, scheduleId: undefined, amount: undefined }));
  }

  function handleSubmit(event) {
    event.preventDefault();
    const nextErrors = {};

    if (!selectedSchedule) {
      nextErrors.scheduleId = 'Select an open installment obligation.';
    }

    const numericAmount = Number(amount);
    if (!amount || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      nextErrors.amount = 'Enter a valid payment amount greater than zero.';
    } else if (selectedSchedule && numericAmount > selectedSchedule.remainingAmount) {
      nextErrors.amount = `Cannot exceed remaining balance (${formatCurrency(
        selectedSchedule.remainingAmount
      )}).`;
    }

    if (paymentMethod !== 'Cash' && !referenceNumber.trim()) {
      nextErrors.referenceNumber = `Reference number is required for ${paymentMethod}.`;
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    try {
      const txn = onSubmitPayment({
        scheduleId,
        amount: numericAmount,
        paymentMethod,
        referenceNumber,
        notes,
      });

      addToast({
        title: `Payment recorded (${txn.receiptNumber})`,
        description: `${formatCurrency(txn.amount)} allocated to ${txn.memberName} · ${txn.groupName}.`,
        variant: 'success',
      });
      onClose();
    } catch (err) {
      setErrors({ form: err.message || 'Unable to record payment.' });
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record payment"
      description="Create an immutable payment receipt and allocate it to an open installment schedule."
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="record-payment-form"
            disabled={openSchedules.length === 0}
          >
            Confirm & allocate payment
          </Button>
        </>
      }
    >
      {openSchedules.length === 0 ? (
        <p className="text-sm text-ink-secondary">
          All December 2026 installment obligations in this view are fully settled.
        </p>
      ) : (
        <form id="record-payment-form" onSubmit={handleSubmit} className="space-y-4">
          {errors.form ? (
            <div className="rounded-control border border-[#F6D0D0] bg-status-danger-bg px-3 py-2 text-xs font-medium text-[#B33939]">
              {errors.form}
            </div>
          ) : null}

          <Select
            label="Member & installment obligation"
            required
            value={scheduleId}
            onChange={(e) => handleScheduleChange(e.target.value)}
            error={errors.scheduleId}
            options={openSchedules.map((sch) => ({
              value: sch.id,
              label: `${sch.memberName} — ${sch.groupName} (Cycle ${sch.cycleNumber}) · Due ${formatCurrency(
                sch.remainingAmount
              )}`,
            }))}
          />

          {selectedSchedule ? (
            <div className="grid grid-cols-3 gap-3 rounded-control border border-border bg-canvas p-3 text-xs">
              <div>
                <p className="text-ink-secondary">Expected</p>
                <p className="mt-1 font-semibold text-ink-primary tabular-nums">
                  {formatCurrency(selectedSchedule.expectedAmount)}
                </p>
              </div>
              <div>
                <p className="text-ink-secondary">Allocated</p>
                <p className="mt-1 font-semibold text-ink-primary tabular-nums">
                  {formatCurrency(selectedSchedule.allocatedAmount)}
                </p>
              </div>
              <div>
                <p className="text-ink-secondary">Remaining due</p>
                <p className="mt-1 font-semibold text-brand tabular-nums">
                  {formatCurrency(selectedSchedule.remainingAmount)}
                </p>
              </div>
              <div className="col-span-3 border-t border-border pt-2 text-[11px] text-ink-secondary">
                Due date: {formatDate(selectedSchedule.dueDate)} · Partial payments are supported.
              </div>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Input
                label="Amount received"
                required
                type="number"
                min="1"
                step="1"
                leftAdornment="₹"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setErrors((prev) => ({ ...prev, amount: undefined }));
                }}
                error={errors.amount}
                placeholder="0"
                className="tabular-nums"
              />
              {selectedSchedule && Number(amount) !== selectedSchedule.remainingAmount ? (
                <button
                  type="button"
                  onClick={() => setAmount(String(selectedSchedule.remainingAmount))}
                  className="mt-1 text-xs font-medium text-brand hover:underline"
                >
                  Fill full remaining ({formatCurrency(selectedSchedule.remainingAmount)})
                </button>
              ) : null}
            </div>

            <Select
              label="Payment method"
              required
              value={paymentMethod}
              onChange={(e) => {
                setPaymentMethod(e.target.value);
                setErrors((prev) => ({ ...prev, referenceNumber: undefined }));
              }}
              options={PAYMENT_METHODS}
            />
          </div>

          <Input
            label="Reference number"
            required={paymentMethod !== 'Cash'}
            value={referenceNumber}
            onChange={(e) => {
              setReferenceNumber(e.target.value);
              setErrors((prev) => ({ ...prev, referenceNumber: undefined }));
            }}
            error={errors.referenceNumber}
            placeholder={
              paymentMethod === 'Cash'
                ? 'Optional receipt slip number'
                : 'Transaction / UTR / Cheque reference'
            }
          />

          <div className="flex flex-col gap-1.5">
            <label htmlFor="payment-notes" className="text-[13px] font-medium text-ink-primary">
              Allocation notes
            </label>
            <textarea
              id="payment-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional note for audit trail"
              className="w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
          </div>
        </form>
      )}
    </Modal>
  );
}
