import { useEffect, useMemo, useState } from 'react';
import { Check, Info, ShieldCheck } from 'lucide-react';
import { Button, Input, Modal, Select, useToast } from '../ui';
import {
  createIdempotencyKey,
  fromPaise,
  PAYMENT_METHODS,
  toPaise,
  validatePaymentSubmission,
} from '../../domain/financialLedger';
import { cn, formatCurrency, formatDate } from '../../utils/formatters';

export function RecordPaymentModal({
  open,
  onClose,
  openObligations = [],
  initialObligationId = '',
  referenceDate = '2026-12-20',
  existingTransactions = [],
  onSubmitPayment,
  onViewReceipt,
}) {
  const { addToast } = useToast();

  const [mode, setMode] = useState('single'); // 'single' | 'multi'
  const [selectedMemberId, setSelectedMemberId] = useState('all');
  const [singleObligationId, setSingleObligationId] = useState('');
  const [multiAllocations, setMultiAllocations] = useState({}); // { [obligationId]: stringAmount }
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(referenceDate);
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [errors, setErrors] = useState({});
  const [step, setStep] = useState('entry'); // 'entry' | 'confirm'
  const [submitting, setSubmitting] = useState(false);

  const memberOptions = useMemo(() => {
    const map = new Map();
    openObligations.forEach((o) => {
      if (!map.has(o.memberId)) {
        map.set(o.memberId, o.memberName);
      }
    });
    return Array.from(map.entries()).map(([id, name]) => ({
      value: id,
      label: `${name} (${id})`,
    }));
  }, [openObligations]);

  const filteredObligations = useMemo(() => {
    if (selectedMemberId === 'all') return openObligations;
    return openObligations.filter((o) => o.memberId === selectedMemberId);
  }, [openObligations, selectedMemberId]);

  const obligationsMap = useMemo(
    () => new Map(openObligations.map((o) => [o.id, o])),
    [openObligations]
  );

  useEffect(() => {
    if (!open) return;
    const initialOb =
      openObligations.find((o) => o.id === initialObligationId) || openObligations[0] || null;

    setMode('single');
    setSelectedMemberId(initialOb ? initialOb.memberId : 'all');
    setSingleObligationId(initialOb ? initialOb.id : '');
    setMultiAllocations(
      initialOb ? { [initialOb.id]: String(initialOb.remainingBalance) } : {}
    );
    setPaymentAmount(initialOb ? String(initialOb.remainingBalance) : '');
    setPaymentDate(referenceDate);
    setPaymentMethod('UPI');
    setReferenceNumber('');
    setNotes('');
    setIdempotencyKey(createIdempotencyKey());
    setErrors({});
    setStep('entry');
    setSubmitting(false);
  }, [open, initialObligationId, openObligations, referenceDate]);

  const singleObligation = obligationsMap.get(singleObligationId) || null;

  const multiTotalPaise = useMemo(() => {
    return Object.entries(multiAllocations).reduce((sum, [id, amt]) => {
      if (!obligationsMap.has(id)) return sum;
      const p = toPaise(amt);
      return p > 0 ? sum + p : sum;
    }, 0);
  }, [multiAllocations, obligationsMap]);

  function handleMemberFilterChange(nextMemberId) {
    setSelectedMemberId(nextMemberId);
    const matching =
      nextMemberId === 'all'
        ? openObligations
        : openObligations.filter((o) => o.memberId === nextMemberId);

    const first = matching[0] || null;
    setSingleObligationId(first ? first.id : '');
    if (mode === 'single') {
      setPaymentAmount(first ? String(first.remainingBalance) : '');
    }
    setMultiAllocations({});
    setErrors({});
  }

  function handleModeSwitch(nextMode) {
    setMode(nextMode);
    setErrors({});
    if (nextMode === 'multi') {
      // Multi-obligation requires a single specific member
      const activeMem =
        selectedMemberId !== 'all'
          ? selectedMemberId
          : singleObligation?.memberId || memberOptions[0]?.value || 'all';
      setSelectedMemberId(activeMem);
      const nextMap = {};
      if (singleObligation && singleObligation.memberId === activeMem) {
        nextMap[singleObligation.id] = String(
          Number(paymentAmount) > 0 ? paymentAmount : singleObligation.remainingBalance
        );
      }
      setMultiAllocations(nextMap);
      const sumPaise = Object.values(nextMap).reduce((s, v) => s + Math.max(0, toPaise(v)), 0);
      setPaymentAmount(sumPaise > 0 ? String(fromPaise(sumPaise)) : '');
    } else if (singleObligation) {
      setPaymentAmount(String(singleObligation.remainingBalance));
    }
  }

  function toggleMultiObligation(ob) {
    setErrors((prev) => ({ ...prev, allocations: undefined, amount: undefined }));
    setMultiAllocations((prev) => {
      const next = { ...prev };
      if (next[ob.id] !== undefined) {
        delete next[ob.id];
      } else {
        next[ob.id] = String(ob.remainingBalance);
      }
      const total = Object.values(next).reduce((s, v) => s + Math.max(0, toPaise(v)), 0);
      setPaymentAmount(total > 0 ? String(fromPaise(total)) : '');
      return next;
    });
  }

  function updateMultiAmount(obId, val) {
    setErrors((prev) => ({ ...prev, allocations: undefined, amount: undefined }));
    setMultiAllocations((prev) => {
      const next = { ...prev, [obId]: val };
      const total = Object.values(next).reduce((s, v) => s + Math.max(0, toPaise(v)), 0);
      setPaymentAmount(total > 0 ? String(fromPaise(total)) : '');
      return next;
    });
  }

  function buildSubmissionPayload() {
    if (mode === 'single') {
      return {
        memberId: singleObligation?.memberId || '',
        memberName: singleObligation?.memberName || '',
        paymentAmount: Number(paymentAmount),
        paymentDate,
        paymentMethod,
        referenceNumber,
        notes,
        idempotencyKey,
        allocationsInput: singleObligation
          ? [{ obligationId: singleObligation.id, amount: Number(paymentAmount) }]
          : [],
      };
    }

    const allocationsInput = Object.entries(multiAllocations)
      .filter(([id, val]) => obligationsMap.has(id) && toPaise(val) > 0)
      .map(([id, val]) => ({
        obligationId: id,
        amount: Number(val),
      }));

    const firstOb = obligationsMap.get(allocationsInput[0]?.obligationId);
    return {
      memberId: firstOb?.memberId || selectedMemberId,
      memberName: firstOb?.memberName || '',
      paymentAmount: Number(paymentAmount),
      paymentDate,
      paymentMethod,
      referenceNumber,
      notes,
      idempotencyKey,
      allocationsInput,
    };
  }

  function handleReviewStep(event) {
    event.preventDefault();
    const payload = buildSubmissionPayload();
    const validationErrors = validatePaymentSubmission({
      paymentAmount: payload.paymentAmount,
      paymentDate: payload.paymentDate,
      paymentMethod: payload.paymentMethod,
      referenceNumber: payload.referenceNumber,
      allocationsInput: payload.allocationsInput,
      obligationsById: obligationsMap,
      existingTransactions,
      idempotencyKey,
    });

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setErrors({});
    setStep('confirm');
  }

  function handleFinalSubmit() {
    if (submitting) return;
    setSubmitting(true);
    const payload = buildSubmissionPayload();

    try {
      const txn = onSubmitPayment(payload);
      addToast({
        title: `Payment recorded (${txn.receiptNumber})`,
        description: `${formatCurrency(txn.amount)} allocated for ${txn.memberName}.`,
        variant: 'success',
      });
      onClose();
      onViewReceipt?.(txn);
    } catch (err) {
      setStep('entry');
      setErrors(err.validationErrors || { form: err.message || 'Unable to record payment.' });
      setSubmitting(false);
    }
  }

  const draftPayload = buildSubmissionPayload();

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={step === 'confirm' ? 'Confirm payment summary' : 'Record payment'}
      description={
        step === 'confirm'
          ? 'Review allocation totals and reference details before creating the immutable receipt.'
          : 'Record an immutable payment receipt and allocate received funds to one or more obligations.'
      }
      size="lg"
      footer={
        step === 'confirm' ? (
          <>
            <Button
              variant="secondary"
              onClick={() => setStep('entry')}
              disabled={submitting}
            >
              Back to edit
            </Button>
            <Button
              variant="primary"
              leftIcon={Check}
              loading={submitting}
              onClick={handleFinalSubmit}
            >
              Confirm & issue receipt
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="record-payment-form"
              disabled={openObligations.length === 0}
            >
              Review payment summary
            </Button>
          </>
        )
      }
    >
      {openObligations.length === 0 ? (
        <p className="text-sm text-ink-secondary">
          All scheduled installment and initial-payment obligations are currently settled.
        </p>
      ) : step === 'confirm' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 rounded-card border border-border bg-canvas p-4 sm:grid-cols-2">
            <div className="text-xs">
              <p className="text-ink-secondary">Member</p>
              <p className="mt-0.5 text-sm font-semibold text-ink-primary">
                {draftPayload.memberName}
              </p>
              <p className="font-mono text-ink-secondary">{draftPayload.memberId}</p>
            </div>
            <div className="text-xs sm:text-right">
              <p className="text-ink-secondary">Total payment received</p>
              <p className="mt-0.5 text-2xl font-semibold text-ink-primary tabular-nums">
                {formatCurrency(draftPayload.paymentAmount)}
              </p>
              <p className="text-ink-secondary">
                {formatDate(draftPayload.paymentDate)} · {draftPayload.paymentMethod}
              </p>
            </div>
          </div>

          <dl className="divide-y divide-border rounded-card border border-border bg-surface text-xs">
            <div className="flex justify-between px-4 py-2.5">
              <dt className="text-ink-secondary">Transaction reference</dt>
              <dd className="font-mono font-medium text-ink-primary">
                {draftPayload.referenceNumber.trim() || 'Auto-assigned cash slip'}
              </dd>
            </div>
            <div className="flex justify-between px-4 py-2.5">
              <dt className="text-ink-secondary">Idempotency key</dt>
              <dd className="font-mono text-ink-secondary">{idempotencyKey}</dd>
            </div>
          </dl>

          <div>
            <p className="text-xs font-semibold text-ink-secondary">
              Planned allocations ({draftPayload.allocationsInput.length})
            </p>
            <ul className="mt-2 divide-y divide-border rounded-card border border-border bg-surface text-xs">
              {draftPayload.allocationsInput.map((item) => {
                const ob = obligationsMap.get(item.obligationId);
                const postBalance = ob ? Math.max(0, ob.remainingBalance - item.amount) : 0;
                return (
                  <li key={item.obligationId} className="flex items-center justify-between px-4 py-2.5">
                    <div>
                      <p className="font-medium text-ink-primary">
                        {ob?.groupName}{' '}
                        {ob?.obligationType === 'initial_payment'
                          ? '· Initial Payment'
                          : `· Cycle ${ob?.cycleNumber}`}
                      </p>
                      <p className="font-mono text-[11px] text-ink-secondary">
                        {item.obligationId} · Post-payment balance {formatCurrency(postBalance)}
                      </p>
                    </div>
                    <span className="font-semibold text-ink-primary tabular-nums">
                      {formatCurrency(item.amount)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="flex items-start gap-2 rounded-control border border-[#D3E0FA] bg-brand-subtle px-3.5 py-2.5 text-xs text-[#2452BF]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
            <p className="leading-4">
              Immutable ledger check passed: Sum of allocations equals total payment and stays
              within remaining obligation balances.
            </p>
          </div>
        </div>
      ) : (
        <form id="record-payment-form" onSubmit={handleReviewStep} className="space-y-4" noValidate>
          {errors.form ? (
            <div className="rounded-control border border-[#F6D0D0] bg-status-danger-bg px-3 py-2 text-xs font-medium text-[#B33939]">
              {errors.form}
            </div>
          ) : null}

          {/* Allocation Mode Switch + Member Filter */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label="Filter by member"
              value={selectedMemberId}
              onChange={(e) => handleMemberFilterChange(e.target.value)}
              options={[
                ...(mode === 'single' ? [{ value: 'all', label: 'All members with open dues' }] : []),
                ...memberOptions,
              ]}
            />

            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium text-ink-primary">Allocation mode</span>
              <div className="grid grid-cols-2 rounded-control border border-border bg-canvas p-0.5">
                {[
                  { id: 'single', label: 'Single obligation' },
                  { id: 'multi', label: 'Multiple obligations' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleModeSwitch(opt.id)}
                    className={cn(
                      'h-8 rounded-[6px] px-2 text-xs font-medium transition-colors',
                      mode === opt.id
                        ? 'bg-surface text-ink-primary shadow-card'
                        : 'text-ink-secondary hover:text-ink-primary'
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {mode === 'single' ? (
            <>
              <Select
                label="Installment or initial-payment obligation"
                required
                value={singleObligationId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSingleObligationId(nextId);
                  const found = obligationsMap.get(nextId);
                  if (found) setPaymentAmount(String(found.remainingBalance));
                  setErrors({});
                }}
                error={errors.allocations}
                options={filteredObligations.map((ob) => ({
                  value: ob.id,
                  label: `${ob.memberName} — ${ob.groupName} (${
                    ob.obligationType === 'initial_payment'
                      ? 'Initial payment'
                      : `Cycle ${ob.cycleNumber}`
                  }) · Due ${formatCurrency(ob.remainingBalance)}`,
                }))}
              />

              {singleObligation ? (
                <div className="grid grid-cols-3 gap-3 rounded-control border border-border bg-canvas p-3 text-xs">
                  <div>
                    <p className="text-ink-secondary">Expected</p>
                    <p className="mt-1 font-semibold text-ink-primary tabular-nums">
                      {formatCurrency(singleObligation.expectedAmount)}
                    </p>
                  </div>
                  <div>
                    <p className="text-ink-secondary">Valid paid</p>
                    <p className="mt-1 font-semibold text-ink-primary tabular-nums">
                      {formatCurrency(singleObligation.allocatedAmount)}
                    </p>
                  </div>
                  <div>
                    <p className="text-ink-secondary">Outstanding</p>
                    <p className="mt-1 font-semibold text-brand tabular-nums">
                      {formatCurrency(singleObligation.remainingBalance)}
                    </p>
                  </div>
                  <div className="col-span-3 border-t border-border pt-2 text-[11px] text-ink-secondary">
                    {singleObligation.obligationType === 'initial_payment'
                      ? `Initial payment (${singleObligation.accountingTreatment?.replace(
                          /_/g,
                          ' '
                        )}) · `
                      : `Cycle ${singleObligation.cycleNumber} installment · `}
                    Due {formatDate(singleObligation.dueDate)}
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium text-ink-primary">
                  Select obligations to allocate ({filteredObligations.length} open)
                </span>
                <span className="text-xs font-medium text-ink-secondary tabular-nums">
                  Allocated total: {formatCurrency(fromPaise(multiTotalPaise))}
                </span>
              </div>

              {filteredObligations.length === 0 ? (
                <p className="rounded-control border border-border bg-canvas p-3 text-xs text-ink-secondary">
                  No open obligations found for this member.
                </p>
              ) : (
                <ul className="max-h-48 divide-y divide-border overflow-y-auto rounded-card border border-border bg-surface">
                  {filteredObligations.map((ob) => {
                    const checked = multiAllocations[ob.id] !== undefined;
                    return (
                      <li key={ob.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleMultiObligation(ob)}
                            className="h-4 w-4 rounded border-border text-brand focus:ring-brand"
                          />
                          <div className="min-w-0">
                            <p className="truncate font-medium text-ink-primary">
                              {ob.groupName} ·{' '}
                              {ob.obligationType === 'initial_payment'
                                ? 'Initial payment'
                                : `Cycle ${ob.cycleNumber}`}
                            </p>
                            <p className="font-mono text-[11px] text-ink-secondary">
                              {ob.id} · Due {formatCurrency(ob.remainingBalance)}
                            </p>
                          </div>
                        </label>
                        {checked ? (
                          <input
                            type="number"
                            min="1"
                            max={ob.remainingBalance}
                            value={multiAllocations[ob.id]}
                            onChange={(e) => updateMultiAmount(ob.id, e.target.value)}
                            aria-label={`Allocation amount for ${ob.id}`}
                            className="h-8 w-28 rounded-control border border-border bg-surface px-2 text-right font-medium text-ink-primary tabular-nums focus:border-brand focus:outline-none"
                          />
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
              {errors.allocations ? (
                <p className="text-xs font-medium text-status-danger">{errors.allocations}</p>
              ) : null}
            </div>
          )}

          {/* Amount, Date, Method, Reference */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <Input
                label="Payment amount"
                required
                type="number"
                min="1"
                step="1"
                leftAdornment="₹"
                value={paymentAmount}
                readOnly={mode === 'multi'}
                onChange={(e) => {
                  setPaymentAmount(e.target.value);
                  setErrors((prev) => ({ ...prev, amount: undefined }));
                }}
                error={errors.amount}
                className="tabular-nums"
              />
              {mode === 'single' &&
              singleObligation &&
              Number(paymentAmount) !== singleObligation.remainingBalance ? (
                <button
                  type="button"
                  onClick={() => setPaymentAmount(String(singleObligation.remainingBalance))}
                  className="mt-1 text-xs font-medium text-brand hover:underline"
                >
                  Fill remaining ({formatCurrency(singleObligation.remainingBalance)})
                </button>
              ) : null}
            </div>

            <Input
              label="Payment date"
              required
              type="date"
              value={paymentDate}
              onChange={(e) => {
                setPaymentDate(e.target.value);
                setErrors((prev) => ({ ...prev, paymentDate: undefined }));
              }}
              error={errors.paymentDate}
            />

            <Select
              label="Payment method"
              required
              value={paymentMethod}
              onChange={(e) => {
                setPaymentMethod(e.target.value);
                setErrors((prev) => ({ ...prev, referenceNumber: undefined }));
              }}
              options={PAYMENT_METHODS.map((m) => ({ value: m, label: m }))}
            />
          </div>

          <Input
            label="Transaction reference"
            required={paymentMethod !== 'Cash'}
            value={referenceNumber}
            onChange={(e) => {
              setReferenceNumber(e.target.value);
              setErrors((prev) => ({ ...prev, referenceNumber: undefined }));
            }}
            error={errors.referenceNumber}
            placeholder={
              paymentMethod === 'Cash'
                ? 'Optional cash slip reference'
                : 'Unique UTR / Cheque / Bank reference'
            }
          />

          <div className="flex flex-col gap-1.5">
            <label htmlFor="payment-notes" className="text-[13px] font-medium text-ink-primary">
              Notes (optional)
            </label>
            <textarea
              id="payment-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional audit note"
              className="w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
          </div>

          <div className="flex items-center justify-between rounded-control border border-border bg-canvas px-3 py-2 text-[11px] text-ink-secondary">
            <span className="flex items-center gap-1.5">
              <Info className="h-3.5 w-3.5" strokeWidth={1.5} />
              Duplicate-submission protection active
            </span>
            <span className="font-mono">{idempotencyKey}</span>
          </div>
        </form>
      )}
    </Modal>
  );
}
