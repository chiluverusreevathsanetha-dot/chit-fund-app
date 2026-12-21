import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, Info, ShieldAlert } from 'lucide-react';
import { Button, Input, Modal, StatusBadge, useToast } from '../ui';
import {
  calculateAuctionBreakdown,
  evaluateAuctionEligibility,
} from '../../domain/auctionDividendEngine';
import { cn, formatCurrency } from '../../utils/formatters';

export function ConductAuctionModal({
  open,
  onClose,
  auction,
  group,
  members = [],
  enrollments = [],
  auctions = [],
  schedules = [],
  correctionMode = false,
  onConfirmAuction,
  onCorrectAuction,
}) {
  const { addToast } = useToast();

  const [winnerId, setWinnerId] = useState('');
  const [winningBidDiscount, setWinningBidDiscount] = useState('');
  const [deductions, setDeductions] = useState('0');
  const [adjustments, setAdjustments] = useState('0');
  const [customRecipientCount, setCustomRecipientCount] = useState('');
  const [exceptions, setExceptions] = useState({});
  const [exceptionTargetId, setExceptionTargetId] = useState(null);
  const [exceptionReasonInput, setExceptionReasonInput] = useState('');
  const [autoGenerateRecords, setAutoGenerateRecords] = useState(true);
  const [notes, setNotes] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');
  const [error, setError] = useState('');

  const eligibilityList = useMemo(() => {
    if (!auction || !group) return [];
    return evaluateAuctionEligibility({
      group,
      cycleNumber: auction.cycleNumber,
      members,
      enrollments,
      auctions,
      schedules,
      exceptions,
    });
  }, [auction, auctions, enrollments, exceptions, group, members, schedules]);

  useEffect(() => {
    if (!open || !auction || !group) return;
    setExceptions({});
    setExceptionTargetId(null);
    setExceptionReasonInput('');
    setAutoGenerateRecords(true);
    setCorrectionReason('');
    setError('');

    if (correctionMode && auction.status === 'completed') {
      setWinnerId(auction.winnerId || '');
      setWinningBidDiscount(String(auction.winningBidDiscount || ''));
      setDeductions(String(auction.calculationSnapshot?.inputs?.deductions ?? 0));
      setAdjustments(String(auction.calculationSnapshot?.inputs?.adjustments ?? 0));
      setCustomRecipientCount(
        String(auction.calculationSnapshot?.inputs?.recipientCount ?? group.memberCount)
      );
      setNotes(auction.notes || '');
    } else {
      const firstEligible = evaluateAuctionEligibility({
        group,
        cycleNumber: auction.cycleNumber,
        members,
        enrollments,
        auctions,
        schedules,
      }).find((e) => e.eligible);

      setWinnerId(firstEligible?.memberId || '');
      setWinningBidDiscount(String(Math.round(group.chitAmount * 0.15)));
      setDeductions('0');
      setAdjustments('0');
      setCustomRecipientCount(String(group.memberCount || ''));
      setNotes(auction.notes || '');
    }
  }, [open, auction, group, correctionMode, members, enrollments, auctions, schedules]);

  const priorPrizedCount = useMemo(() => {
    if (!group || !auction) return 0;
    return auctions.filter(
      (a) =>
        a.groupId === group.id &&
        a.status === 'completed' &&
        Number(a.cycleNumber) !== Number(auction.cycleNumber)
    ).length;
  }, [auctions, auction, group]);

  const cycleSchedules = useMemo(() => {
    if (!group || !auction) return { expected: 0, collected: 0, count: 0 };
    const matching = schedules.filter(
      (s) => s.groupId === group.id && Number(s.cycleNumber) === Number(auction.cycleNumber)
    );
    const expected = matching.reduce((sum, s) => sum + s.expectedAmount, 0);
    const collected = matching.reduce((sum, s) => sum + (s.allocatedAmount || 0), 0);
    return { expected, collected, count: matching.length };
  }, [auction, group, schedules]);

  const calculationPreview = useMemo(() => {
    if (!group) return null;
    return calculateAuctionBreakdown({
      group,
      winningBidDiscount,
      deductions,
      adjustments,
      priorPrizedCount,
      customRecipientCount:
        group.rules?.dividendDistributionRule === 'admin_configured_split'
          ? customRecipientCount
          : null,
    });
  }, [
    adjustments,
    customRecipientCount,
    deductions,
    group,
    priorPrizedCount,
    winningBidDiscount,
  ]);

  if (!auction || !group) return null;

  const selectedEligibility = eligibilityList.find((e) => e.memberId === winnerId) || null;
  const rules = group.rules || {};

  function handleGrantException(memberId) {
    if (exceptionReasonInput.trim().length < 5) {
      setError('Provide a documented exception reason (at least 5 characters).');
      return;
    }
    setExceptions((prev) => ({
      ...prev,
      [memberId]: { reason: exceptionReasonInput.trim(), grantedBy: 'Organizer Admin' },
    }));
    setWinnerId(memberId);
    setExceptionTargetId(null);
    setExceptionReasonInput('');
    setError('');
  }

  function handleSubmit(event) {
    event.preventDefault();
    setError('');

    if (!winnerId) {
      setError('Select an eligible winning member.');
      return;
    }
    if (!calculationPreview?.valid) {
      setError(calculationPreview?.errors?.[0] || 'Fix calculation errors before confirming.');
      return;
    }

    try {
      if (correctionMode) {
        if (correctionReason.trim().length < 5) {
          setError('Provide a traceable correction reason (at least 5 characters).');
          return;
        }
        const updated = onCorrectAuction({
          auctionId: auction.id,
          winnerId,
          winningBidDiscount: Number(winningBidDiscount),
          deductions: Number(deductions || 0),
          adjustments: Number(adjustments || 0),
          reason: correctionReason,
        });
        addToast({
          title: `Traceable correction recorded (${updated.id})`,
          description: `${updated.groupName} Cycle ${updated.cycleNumber} updated with audit history.`,
          variant: 'warning',
        });
      } else {
        const res = onConfirmAuction({
          auctionId: auction.id,
          winnerId,
          winningBidDiscount: Number(winningBidDiscount),
          deductions: Number(deductions || 0),
          adjustments: Number(adjustments || 0),
          customRecipientCount:
            rules.dividendDistributionRule === 'admin_configured_split'
              ? Number(customRecipientCount)
              : null,
          exceptions,
          notes,
          autoGenerateRecords,
        });
        addToast({
          title: `Auction confirmed (${res.auction.id})`,
          description: `Winner: ${res.auction.winnerName} · Net payable ${formatCurrency(
            res.auction.calculationSnapshot.outputs.netPayableAmount
          )} (payout Pending).`,
          variant: 'success',
        });
      }
      onClose();
    } catch (err) {
      setError(err.message || 'Unable to confirm auction.');
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        correctionMode
          ? `Traceable auction correction · ${auction.id}`
          : `Conduct auction · ${group.name} (Cycle ${auction.cycleNumber})`
      }
      description={
        correctionMode
          ? 'Corrections preserve the original snapshot in correction history.'
          : `Total chit value ${formatCurrency(group.chitAmount)} · Due ${auction.auctionDate}`
      }
      size="xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="conduct-auction-form"
            variant={correctionMode ? 'danger' : 'primary'}
            leftIcon={Check}
            disabled={!calculationPreview?.valid || !winnerId}
          >
            {correctionMode ? 'Save traceable correction' : 'Confirm auction result'}
          </Button>
        </>
      }
    >
      <form id="conduct-auction-form" onSubmit={handleSubmit} className="space-y-5">
        {error ? (
          <div className="rounded-control border border-[#F6D0D0] bg-status-danger-bg px-3.5 py-2.5 text-xs font-medium text-[#B33939]">
            {error}
          </div>
        ) : null}

        {/* Configured Group Rules & Collection Context */}
        <div className="grid grid-cols-1 gap-4 rounded-card border border-border bg-canvas p-4 text-xs lg:grid-cols-2">
          <div className="space-y-1.5">
            <p className="font-semibold text-ink-primary">Configured group formula & assumptions</p>
            <p className="text-ink-secondary">
              Commission:{' '}
              <strong className="text-ink-primary">
                {rules.commissionType === 'flat_per_cycle'
                  ? `${formatCurrency(rules.commissionValue)} flat`
                  : `${rules.commissionValue}% of chit`}
              </strong>{' '}
              · Distribution:{' '}
              <strong className="text-ink-primary">
                {String(rules.dividendDistributionRule || 'unconfigured').replace(/_/g, ' ')}
              </strong>
            </p>
            <p className="text-ink-secondary">
              Rounding:{' '}
              <strong className="text-ink-primary">
                {String(rules.roundingRule || 'unconfigured').replace(/_/g, ' ')}
              </strong>{' '}
              · Remainder:{' '}
              <strong className="text-ink-primary">
                {String(rules.remainderHandling || 'carry_forward_pool').replace(/_/g, ' ')}
              </strong>{' '}
              · Cooldown: <strong className="text-ink-primary">{rules.cooldownCycles ?? 0} cycle(s)</strong>
            </p>
          </div>

          <div className="space-y-1.5 border-t border-border pt-3 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
            <p className="font-semibold text-ink-primary">Cycle {auction.cycleNumber} collection snapshot</p>
            <p className="text-ink-secondary">
              Expected pool:{' '}
              <strong className="text-ink-primary tabular-nums">
                {formatCurrency(group.memberCount * group.monthlyInstallment)}
              </strong>{' '}
              · Generated schedules:{' '}
              <strong className="text-ink-primary tabular-nums">{cycleSchedules.count}</strong>
            </p>
            <p className="text-ink-secondary">
              Recorded cycle collections:{' '}
              <strong className="text-ink-primary tabular-nums">
                {formatCurrency(cycleSchedules.collected)}
              </strong>
            </p>
          </div>
        </div>

        {/* Eligibility & Cooldown Inspector */}
        <div>
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-ink-secondary">
              Enrolled members eligibility & cooldown ({eligibilityList.length})
            </h3>
            <span className="text-[11px] text-ink-secondary">
              Rule: {String(rules.winnerEligibility || 'non_prized_and_no_overdue').replace(/_/g, ' ')}
            </span>
          </div>

          <div className="mt-2 max-h-52 divide-y divide-border overflow-y-auto rounded-card border border-border bg-surface">
            {eligibilityList.length === 0 ? (
              <p className="p-4 text-xs text-ink-secondary">
                No active members enrolled in this group yet.
              </p>
            ) : (
              eligibilityList.map((entry) => {
                const isSelected = winnerId === entry.memberId;
                return (
                  <div key={entry.memberId} className="px-4 py-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        className={cn(
                          'flex items-center gap-2.5',
                          entry.eligible ? 'cursor-pointer' : 'cursor-not-allowed opacity-75'
                        )}
                      >
                        <input
                          type="radio"
                          name="auctionWinner"
                          value={entry.memberId}
                          checked={isSelected}
                          disabled={!entry.eligible}
                          onChange={() => {
                            setWinnerId(entry.memberId);
                            setError('');
                          }}
                          className="h-4 w-4 border-border text-brand focus:ring-brand"
                        />
                        <span className="font-medium text-ink-primary">{entry.memberName}</span>
                        <span className="font-mono text-[11px] text-ink-secondary">
                          {entry.memberId}
                        </span>
                      </label>

                      <div className="flex items-center gap-2">
                        {entry.eligible ? (
                          <StatusBadge
                            status="active"
                            label={entry.exceptionApplied ? 'Eligible (Exception)' : 'Eligible'}
                          />
                        ) : (
                          <>
                            <StatusBadge status="overdue" label="Ineligible" />
                            {entry.canGrantOverdueException && !correctionMode ? (
                              <button
                                type="button"
                                onClick={() => setExceptionTargetId(entry.memberId)}
                                className="text-[11px] font-medium text-brand hover:underline"
                              >
                                Grant exception
                              </button>
                            ) : null}
                          </>
                        )}
                      </div>
                    </div>

                    {entry.reasons.length > 0 ? (
                      <p className="mt-1 pl-6 text-[11px] text-[#B33939]">
                        Reason: {entry.reasons.join(' · ')}
                      </p>
                    ) : entry.exceptionApplied ? (
                      <p className="mt-1 pl-6 text-[11px] text-[#8F6210]">
                        Authorized exception: {entry.exceptionApplied.reason}
                      </p>
                    ) : null}

                    {exceptionTargetId === entry.memberId ? (
                      <div className="mt-2 flex flex-wrap items-center gap-2 pl-6">
                        <input
                          type="text"
                          value={exceptionReasonInput}
                          onChange={(e) => setExceptionReasonInput(e.target.value)}
                          placeholder="Reason for overdue eligibility exception"
                          className="h-8 flex-1 rounded-control border border-border px-2.5 text-xs focus:border-brand focus:outline-none"
                        />
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => handleGrantException(entry.memberId)}
                        >
                          Apply exception
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setExceptionTargetId(null);
                            setExceptionReasonInput('');
                          }}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : null}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Bid / Discount, Deductions & Adjustments */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Input
            label="Winning bid discount"
            required
            type="number"
            min="1"
            leftAdornment="₹"
            value={winningBidDiscount}
            onChange={(e) => setWinningBidDiscount(e.target.value)}
            hint={
              Number(winningBidDiscount) > 0
                ? `Gross prize: ${formatCurrency(
                    Math.max(0, group.chitAmount - Number(winningBidDiscount))
                  )}`
                : undefined
            }
            className="tabular-nums"
          />

          <Input
            label="Permitted deductions"
            type="number"
            min="0"
            leftAdornment="₹"
            value={deductions}
            onChange={(e) => setDeductions(e.target.value)}
            hint="Arrears or surety fees"
            className="tabular-nums"
          />

          <Input
            label="Pool adjustments (+/-)"
            type="number"
            leftAdornment="₹"
            value={adjustments}
            onChange={(e) => setAdjustments(e.target.value)}
            hint="e.g. Prior carried remainder"
            className="tabular-nums"
          />
        </div>

        {rules.dividendDistributionRule === 'admin_configured_split' ? (
          <Input
            label="Configured dividend recipient count"
            required
            type="number"
            min="1"
            value={customRecipientCount}
            onChange={(e) => setCustomRecipientCount(e.target.value)}
            className="max-w-xs tabular-nums"
          />
        ) : null}

        {/* Calculation Preview Panel */}
        {calculationPreview?.requiresConfiguration ? (
          <div className="flex items-start gap-2.5 rounded-control border border-[#F3DFB5] bg-status-warning-bg px-4 py-3 text-xs text-[#8F6210]">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
            <div>
              <p className="font-semibold">Administrator configuration required</p>
              <p className="mt-0.5">{calculationPreview.errors[0]}</p>
            </div>
          </div>
        ) : !calculationPreview?.valid ? (
          <div className="flex items-start gap-2.5 rounded-control border border-[#F6D0D0] bg-status-danger-bg px-4 py-3 text-xs text-[#B33939]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
            <div>
              <p className="font-semibold">Invalid calculation inputs</p>
              <p className="mt-0.5">{calculationPreview?.errors?.[0]}</p>
            </div>
          </div>
        ) : (
          <div className="rounded-card border border-border bg-canvas p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-ink-primary">
                Auction calculation breakdown
              </p>
              <span className="font-mono text-[11px] text-ink-secondary">
                {calculationPreview.inputs.recipientCount} dividend recipients
              </span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
              <div>
                <p className="text-ink-secondary">Total chit value</p>
                <p className="mt-0.5 font-semibold text-ink-primary tabular-nums">
                  {formatCurrency(calculationPreview.inputs.chitAmount)}
                </p>
              </div>
              <div>
                <p className="text-ink-secondary">Winning discount</p>
                <p className="mt-0.5 font-semibold text-ink-primary tabular-nums">
                  {formatCurrency(calculationPreview.inputs.winningBidDiscount)}
                </p>
              </div>
              <div>
                <p className="text-ink-secondary">Organizer commission</p>
                <p className="mt-0.5 font-semibold text-ink-primary tabular-nums">
                  {formatCurrency(calculationPreview.outputs.commissionAmount)}
                </p>
              </div>
              <div>
                <p className="text-ink-secondary">Net dividend pool</p>
                <p className="mt-0.5 font-semibold text-brand tabular-nums">
                  {formatCurrency(calculationPreview.outputs.netDividendPool)}
                </p>
              </div>
              <div>
                <p className="text-ink-secondary">Dividend / member</p>
                <p className="mt-0.5 font-semibold text-[#116B49] tabular-nums">
                  {formatCurrency(calculationPreview.outputs.dividendPerMember)}
                </p>
              </div>
              <div>
                <p className="text-ink-secondary">Unallocated remainder</p>
                <p className="mt-0.5 font-semibold text-ink-primary tabular-nums">
                  {formatCurrency(calculationPreview.outputs.unallocatedRemainder)}
                </p>
              </div>
              <div>
                <p className="text-ink-secondary">Gross winner pot</p>
                <p className="mt-0.5 font-semibold text-ink-primary tabular-nums">
                  {formatCurrency(calculationPreview.outputs.grossWinnerAmount)}
                </p>
              </div>
              <div>
                <p className="text-ink-secondary">Net payable to winner</p>
                <p className="mt-0.5 text-sm font-semibold text-ink-primary tabular-nums">
                  {formatCurrency(calculationPreview.outputs.netPayableAmount)}
                </p>
              </div>
            </div>
          </div>
        )}

        {correctionMode ? (
          <Input
            label="Traceable correction reason"
            required
            value={correctionReason}
            onChange={(e) => setCorrectionReason(e.target.value)}
            placeholder="Explain why this completed auction result is being corrected"
          />
        ) : (
          <div className="space-y-3">
            <label className="flex items-center gap-2 text-xs text-ink-primary">
              <input
                type="checkbox"
                checked={autoGenerateRecords}
                onChange={(e) => setAutoGenerateRecords(e.target.checked)}
                className="h-4 w-4 rounded border-border text-brand focus:ring-brand"
              />
              Generate Dividend record (Pending review) and Payout record (Pending approval — not disbursed)
            </label>

            <div className="flex items-start gap-2 rounded-control border border-[#D3E0FA] bg-brand-subtle px-3 py-2 text-[11px] text-[#2452BF]">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
              <span>
                Winner selection records the entitlement for{' '}
                <strong>{selectedEligibility?.memberName || 'winner'}</strong>; cash disbursement
                still requires explicit Payout approval and confirmation.
              </span>
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
}
