/**
 * Pure domain engine for Auction Chits, Winner Eligibility & Cooldown,
 * Configurable Dividend Calculations, Friendship Chit Recipients, and Payout Lifecycle.
 *
 * All monetary arithmetic uses integer paise internally (from financialLedger.js)
 * and never hardcodes a universal auction calculation formula.
 */

import { fromPaise, isValidIsoDate, toPaise } from './financialLedger.js';

export const AUCTION_STATUSES = [
  'scheduled',
  'open',
  'in_progress',
  'completed',
  'cancelled',
];

export const PAYOUT_STATUSES = ['pending', 'approved', 'disbursed', 'failed'];

export const PAYOUT_METHODS = ['Bank transfer', 'UPI', 'Cheque', 'Cash', 'Other'];

/**
 * Evaluate eligibility and cooldown for every enrolled member of an Auction Chit group.
 * Never silently omits ineligible members — returns explicit eligibility reasons.
 */
export function evaluateAuctionEligibility({
  group,
  cycleNumber,
  members = [],
  enrollments = [],
  auctions = [],
  schedules = [],
  exceptions = {}, // { [memberId]: { reason, grantedBy } }
}) {
  if (!group) return [];

  const rules = group.rules || {};
  const eligibilityRule = rules.winnerEligibility || 'non_prized_and_no_overdue';
  const cooldownCycles = Number(rules.cooldownCycles ?? 0);

  const groupEnrollments = enrollments.filter(
    (e) => e.groupId === group.id && e.status === 'active'
  );

  // Map prior completed auction wins for this group (excluding current cycleNumber)
  const completedGroupAuctions = auctions.filter(
    (a) =>
      a.groupId === group.id &&
      a.status === 'completed' &&
      Number(a.cycleNumber) !== Number(cycleNumber)
  );

  return groupEnrollments
    .map((enr) => {
      const member = members.find((m) => m.id === enr.memberId);
      if (!member) return null;

      const reasons = [];
      let exceptionApplied = null;

      // 1. Active member status check
      if (member.status !== 'active') {
        reasons.push('Member status is Inactive');
      }

      // 2. Prior wins & cooldown check
      const memberWins = completedGroupAuctions
        .filter((a) => a.winnerId === member.id)
        .sort((a, b) => Number(b.cycleNumber) - Number(a.cycleNumber));
      const latestWin = memberWins[0] || null;
      const previousWinCycle = latestWin ? Number(latestWin.cycleNumber) : null;

      let cooldownRemaining = 0;
      if (previousWinCycle !== null) {
        if (
          eligibilityRule === 'non_prized_only' ||
          eligibilityRule === 'non_prized_and_no_overdue'
        ) {
          reasons.push(`Already won Cycle ${previousWinCycle} (non-prized rule)`);
        } else if (cooldownCycles > 0) {
          const cyclesSinceWin = Number(cycleNumber) - previousWinCycle;
          if (cyclesSinceWin <= cooldownCycles) {
            cooldownRemaining = cooldownCycles - cyclesSinceWin + 1;
            reasons.push(
              `In ${cooldownCycles}-cycle cooldown after Cycle ${previousWinCycle} win (${cooldownRemaining} cycle remaining)`
            );
          }
        }
      }

      // 3. Overdue installment check
      const overdueSchedules = schedules.filter(
        (s) =>
          s.groupId === group.id &&
          s.memberId === member.id &&
          s.status === 'overdue' &&
          Number(s.remainingBalance ?? s.expectedAmount - (s.allocatedAmount || 0)) > 0
      );
      const overdueAmountPaise = overdueSchedules.reduce(
        (sum, s) =>
          sum +
          toPaise(s.remainingBalance ?? Math.max(0, s.expectedAmount - (s.allocatedAmount || 0))),
        0
      );
      const hasOverdue = overdueAmountPaise > 0;

      if (hasOverdue && eligibilityRule === 'non_prized_and_no_overdue') {
        const exc = exceptions[member.id];
        if (exc && exc.reason) {
          exceptionApplied = exc;
        } else {
          reasons.push(
            `Has ${overdueSchedules.length} overdue installment(s) totaling ₹${fromPaise(
              overdueAmountPaise
            )}`
          );
        }
      }

      return {
        memberId: member.id,
        memberName: member.fullName,
        memberPhone: member.phone,
        memberStatus: member.status,
        eligible: reasons.length === 0,
        reasons,
        hasOverdue,
        overdueAmount: fromPaise(overdueAmountPaise),
        previousWinCycle,
        cooldownRemaining,
        exceptionApplied,
        canGrantOverdueException:
          hasOverdue &&
          member.status === 'active' &&
          previousWinCycle === null &&
          eligibilityRule === 'non_prized_and_no_overdue',
      };
    })
    .filter(Boolean);
}

/**
 * Compute configurable auction calculation breakdown in integer paise.
 * Never invents missing/ambiguous rules — returns requiresConfiguration: true if incomplete.
 */
export function calculateAuctionBreakdown({
  group,
  winningBidDiscount,
  deductions = 0,
  adjustments = 0,
  priorPrizedCount = 0,
  customRecipientCount = null,
}) {
  if (!group || group.type !== 'Auction') {
    return {
      valid: false,
      requiresConfiguration: true,
      errors: ['Selected group is not an Auction Chit group.'],
    };
  }

  const rules = group.rules || {};
  const missingRules = [];
  if (!rules.commissionType) missingRules.push('commissionType');
  if (rules.commissionValue === undefined || rules.commissionValue === '') {
    missingRules.push('commissionValue');
  }
  if (!rules.dividendDistributionRule) missingRules.push('dividendDistributionRule');
  if (!rules.roundingRule) missingRules.push('roundingRule');

  if (missingRules.length > 0) {
    return {
      valid: false,
      requiresConfiguration: true,
      missingRules,
      errors: [
        `Group rules incomplete (${missingRules.join(
          ', '
        )}). Administrator configuration is required before calculating.`,
      ],
    };
  }

  const errors = [];
  const chitPaise = toPaise(group.chitAmount);
  const discountNum = Number(winningBidDiscount);
  const discountPaise = toPaise(discountNum);
  const deductionsNum = Number(deductions || 0);
  const deductionsPaise = toPaise(deductionsNum);
  const adjustmentsNum = Number(adjustments || 0);
  const adjustmentsPaise = toPaise(adjustmentsNum);

  if (!Number.isFinite(discountNum) || discountPaise <= 0) {
    errors.push('Winning bid discount must be greater than zero.');
  } else if (discountPaise >= chitPaise) {
    errors.push('Winning bid discount must be less than total chit value.');
  }

  if (!Number.isFinite(deductionsNum) || deductionsPaise < 0) {
    errors.push('Deductions cannot be negative.');
  }

  if (!Number.isFinite(adjustmentsNum)) {
    errors.push('Adjustments must be a valid number.');
  }

  // Commission in integer paise
  const commValue = Number(rules.commissionValue);
  let commissionPaise = 0;
  if (!Number.isFinite(commValue) || commValue < 0) {
    errors.push('Configured commission value is invalid.');
  } else if (rules.commissionType === 'percentage_of_chit') {
    commissionPaise = Math.round((chitPaise * commValue) / 100);
  } else if (rules.commissionType === 'flat_per_cycle') {
    commissionPaise = toPaise(commValue);
  } else {
    return {
      valid: false,
      requiresConfiguration: true,
      errors: [`Unsupported commission type "${rules.commissionType}". Administrator configuration required.`],
    };
  }

  // Determine recipient count from group's dividend distribution rule
  let recipientCount = 0;
  if (rules.dividendDistributionRule === 'equal_all_members') {
    recipientCount = Number(group.memberCount) || 0;
  } else if (rules.dividendDistributionRule === 'non_prized_members_only') {
    recipientCount = Math.max(0, (Number(group.memberCount) || 0) - Number(priorPrizedCount || 0) - 1);
  } else if (rules.dividendDistributionRule === 'admin_configured_split') {
    if (!Number.isInteger(Number(customRecipientCount)) || Number(customRecipientCount) < 1) {
      return {
        valid: false,
        requiresConfiguration: true,
        errors: [
          'Group uses a custom organizer-configured split. Specify the recipient count for this cycle.',
        ],
      };
    }
    recipientCount = Number(customRecipientCount);
  } else {
    return {
      valid: false,
      requiresConfiguration: true,
      errors: [
        `Unsupported dividend distribution rule "${rules.dividendDistributionRule}". Administrator configuration required.`,
      ],
    };
  }

  if (recipientCount < 1) {
    errors.push('Eligible dividend recipient count must be at least 1.');
  }

  const netDividendPoolPaise = discountPaise - commissionPaise + adjustmentsPaise;
  if (netDividendPoolPaise < 0) {
    errors.push(
      `Net dividend pool cannot be negative (discount ₹${fromPaise(
        discountPaise
      )} minus commission ₹${fromPaise(commissionPaise)}).`
    );
  }

  const grossWinnerPaise = chitPaise - discountPaise;
  const netPayablePaise = grossWinnerPaise - deductionsPaise;
  if (netPayablePaise < 0) {
    errors.push('Net winner payout cannot be negative after deductions.');
  }

  if (errors.length > 0) {
    return {
      valid: false,
      requiresConfiguration: false,
      errors,
    };
  }

  // Apply configured rupee-level rounding (100 paise = ₹1)
  const exactSharePaise = netDividendPoolPaise / recipientCount;
  let roundedSharePaise = 0;

  if (rules.roundingRule === 'nearest_rupee') {
    roundedSharePaise = Math.round(exactSharePaise / 100) * 100;
  } else if (rules.roundingRule === 'floor_rupee') {
    roundedSharePaise = Math.floor(exactSharePaise / 100) * 100;
  } else if (rules.roundingRule === 'ceil_rupee') {
    roundedSharePaise = Math.ceil(exactSharePaise / 100) * 100;
  } else {
    return {
      valid: false,
      requiresConfiguration: true,
      errors: [`Unsupported rounding rule "${rules.roundingRule}". Administrator configuration required.`],
    };
  }

  const totalDistributedPaise = roundedSharePaise * recipientCount;
  const unallocatedRemainderPaise = netDividendPoolPaise - totalDistributedPaise;
  const remainderHandling = rules.remainderHandling || 'carry_forward_pool';

  if (unallocatedRemainderPaise < 0 && remainderHandling === 'carry_forward_pool') {
    // Ceil rounding can exceed pool; flag clearly if carry_forward_pool cannot absorb negative deficit
    return {
      valid: false,
      requiresConfiguration: false,
      errors: [
        `Ceiling rounding distributes ₹${fromPaise(totalDistributedPaise)}, exceeding net pool ₹${fromPaise(
          netDividendPoolPaise
        )} by ₹${fromPaise(Math.abs(unallocatedRemainderPaise))}. Adjust remainder handling or use floor/nearest rounding.`,
      ],
    };
  }

  const netMemberInstallmentPaise = Math.max(
    0,
    toPaise(group.monthlyInstallment) - roundedSharePaise
  );

  return {
    valid: true,
    requiresConfiguration: false,
    errors: [],
    inputs: {
      chitAmount: fromPaise(chitPaise),
      winningBidDiscount: fromPaise(discountPaise),
      commissionType: rules.commissionType,
      commissionValue: commValue,
      dividendDistributionRule: rules.dividendDistributionRule,
      roundingRule: rules.roundingRule,
      remainderHandling,
      recipientCount,
      deductions: fromPaise(deductionsPaise),
      adjustments: fromPaise(adjustmentsPaise),
    },
    outputs: {
      commissionAmount: fromPaise(commissionPaise),
      netDividendPool: fromPaise(netDividendPoolPaise),
      dividendPerMember: fromPaise(roundedSharePaise),
      totalDistributed: fromPaise(totalDistributedPaise),
      unallocatedRemainder: fromPaise(unallocatedRemainderPaise),
      grossWinnerAmount: fromPaise(grossWinnerPaise),
      netPayableAmount: fromPaise(netPayablePaise),
      netMemberInstallment: fromPaise(netMemberInstallmentPaise),
    },
  };
}

/**
 * Create a new scheduled/draft auction cycle, preventing duplicate active cycles.
 */
export function createAuctionCycleRecord({
  group,
  cycleNumber,
  auctionDate,
  notes = '',
  existingAuctions = [],
  nowIso = new Date().toISOString(),
}) {
  if (!group || group.type !== 'Auction') {
    throw new Error('Only Auction Chit groups can create auction cycles.');
  }
  const cycleNum = Number(cycleNumber);
  if (!Number.isInteger(cycleNum) || cycleNum < 1 || cycleNum > group.totalCycles) {
    throw new Error(`Cycle number must be between 1 and ${group.totalCycles}.`);
  }
  if (!isValidIsoDate(auctionDate)) {
    throw new Error('Provide a valid auction date (YYYY-MM-DD).');
  }

  const duplicate = existingAuctions.find(
    (a) =>
      a.groupId === group.id &&
      Number(a.cycleNumber) === cycleNum &&
      a.status !== 'cancelled'
  );
  if (duplicate) {
    throw new Error(
      `Cycle ${cycleNum} already has an active/completed auction (${duplicate.id}) for ${group.name}.`
    );
  }

  const nextSeq =
    existingAuctions.reduce((max, a) => {
      const n = Number(String(a.id || '').replace(/\D/g, ''));
      return Number.isFinite(n) ? Math.max(max, n) : max;
    }, 400) + 1;

  return {
    id: `AUC-${nextSeq}`,
    groupId: group.id,
    groupName: group.name,
    cycleNumber: cycleNum,
    auctionDate,
    chitAmount: group.chitAmount,
    expectedMonthlyCollection: group.memberCount * group.monthlyInstallment,
    status: 'open',
    winnerId: null,
    winnerName: null,
    winningBidDiscount: 0,
    commissionAmount: 0,
    dividendPool: 0,
    calculationSnapshot: null,
    correctionHistory: [],
    notes: String(notes || '').trim(),
    createdAt: nowIso,
  };
}

/**
 * Confirm an auction cycle, locking its winner and exact calculation snapshot.
 */
export function finalizeAuctionRecord({
  auction,
  group,
  winnerMember,
  eligibilityEntry,
  winningBidDiscount,
  deductions = 0,
  adjustments = 0,
  priorPrizedCount = 0,
  customRecipientCount = null,
  notes = '',
  confirmedBy = 'Organizer Admin',
  nowIso = new Date().toISOString(),
}) {
  if (!auction) throw new Error('Auction cycle record not found.');
  if (auction.status === 'completed') {
    throw new Error('Completed auctions cannot be silently overwritten. Use a traceable correction.');
  }
  if (auction.status === 'cancelled') {
    throw new Error('Cancelled auctions cannot be finalized.');
  }
  if (!winnerMember) {
    throw new Error('Select an eligible winning member.');
  }
  if (eligibilityEntry && !eligibilityEntry.eligible) {
    throw new Error(
      `${winnerMember.fullName} is ineligible: ${eligibilityEntry.reasons.join('; ')}`
    );
  }

  const breakdown = calculateAuctionBreakdown({
    group,
    winningBidDiscount,
    deductions,
    adjustments,
    priorPrizedCount,
    customRecipientCount,
  });

  if (!breakdown.valid) {
    throw new Error(breakdown.errors[0] || 'Auction calculation is invalid.');
  }

  return {
    ...auction,
    status: 'completed',
    winnerId: winnerMember.id,
    winnerName: winnerMember.fullName,
    winningBidDiscount: breakdown.inputs.winningBidDiscount,
    commissionAmount: breakdown.outputs.commissionAmount,
    dividendPool: breakdown.outputs.netDividendPool,
    calculationSnapshot: breakdown,
    eligibilityNote: eligibilityEntry?.exceptionApplied
      ? `Exception applied: ${eligibilityEntry.exceptionApplied.reason}`
      : 'Standard eligibility verified',
    notes: String(notes || auction.notes || '').trim(),
    confirmedBy,
    confirmedAt: nowIso,
  };
}

/**
 * Apply a traceable correction to an already completed auction.
 */
export function applyAuctionCorrectionRecord({
  auction,
  group,
  winnerMember,
  winningBidDiscount,
  deductions = 0,
  adjustments = 0,
  priorPrizedCount = 0,
  reason,
  correctedBy = 'Organizer Admin',
  nowIso = new Date().toISOString(),
}) {
  if (!auction || auction.status !== 'completed') {
    throw new Error('Only completed auctions require a traceable correction.');
  }
  const trimmedReason = String(reason || '').trim();
  if (trimmedReason.length < 5) {
    throw new Error('Provide a clear correction reason (at least 5 characters).');
  }

  const breakdown = calculateAuctionBreakdown({
    group,
    winningBidDiscount,
    deductions,
    adjustments,
    priorPrizedCount,
  });
  if (!breakdown.valid) {
    throw new Error(breakdown.errors[0] || 'Corrected calculation is invalid.');
  }

  const correctionEntry = {
    id: `CORR-${Date.now()}`,
    reason: trimmedReason,
    correctedBy,
    correctedAt: nowIso,
    previousWinnerId: auction.winnerId,
    previousWinnerName: auction.winnerName,
    previousDiscount: auction.winningBidDiscount,
    previousNetPayable: auction.calculationSnapshot?.outputs?.netPayableAmount ?? 0,
    nextWinnerId: winnerMember.id,
    nextWinnerName: winnerMember.fullName,
    nextDiscount: breakdown.inputs.winningBidDiscount,
    nextNetPayable: breakdown.outputs.netPayableAmount,
  };

  return {
    ...auction,
    winnerId: winnerMember.id,
    winnerName: winnerMember.fullName,
    winningBidDiscount: breakdown.inputs.winningBidDiscount,
    commissionAmount: breakdown.outputs.commissionAmount,
    dividendPool: breakdown.outputs.netDividendPool,
    calculationSnapshot: breakdown,
    correctionHistory: [correctionEntry, ...(auction.correctionHistory || [])],
  };
}

/**
 * Generate a Dividend record linked to a completed Auction, preventing duplicates.
 */
export function generateDividendRecord({
  auction,
  existingDividends = [],
  nowIso = new Date().toISOString(),
}) {
  if (!auction || auction.status !== 'completed' || !auction.calculationSnapshot) {
    throw new Error('Dividends can only be generated from a completed auction.');
  }

  const duplicate = existingDividends.find(
    (d) =>
      d.auctionId === auction.id ||
      (d.groupId === auction.groupId && Number(d.cycleNumber) === Number(auction.cycleNumber))
  );
  if (duplicate) {
    throw new Error(
      `Dividend record ${duplicate.id} already exists for ${auction.groupName} Cycle ${auction.cycleNumber}.`
    );
  }

  const nextSeq =
    existingDividends.reduce((max, d) => {
      const n = Number(String(d.id || '').replace(/\D/g, ''));
      return Number.isFinite(n) ? Math.max(max, n) : max;
    }, 600) + 1;

  const snap = auction.calculationSnapshot;
  return {
    id: `DIV-${nextSeq}`,
    auctionId: auction.id,
    groupId: auction.groupId,
    groupName: auction.groupName,
    cycleNumber: auction.cycleNumber,
    dividendPool: snap.outputs.netDividendPool,
    eligibleMemberCount: snap.inputs.recipientCount,
    dividendPerMember: snap.outputs.dividendPerMember,
    totalDistributed: snap.outputs.totalDistributed,
    unallocatedRemainder: snap.outputs.unallocatedRemainder,
    remainderHandling: snap.inputs.remainderHandling,
    allocationStatus: 'pending_review',
    calculationSnapshot: snap,
    correctionHistory: [],
    createdAt: nowIso,
  };
}

/**
 * Assign a Friendship Chit recipient for a cycle (no auction bidding).
 */
export function assignFriendshipRecipientRecord({
  group,
  cycleNumber,
  member,
  scheduledDate,
  existingRecipients = [],
  notes = '',
  assignedBy = 'Organizer Admin',
  nowIso = new Date().toISOString(),
}) {
  if (!group || group.type !== 'Friendship') {
    throw new Error('Recipient assignment is only for Friendship Chit groups.');
  }
  const cycleNum = Number(cycleNumber);
  if (!Number.isInteger(cycleNum) || cycleNum < 1 || cycleNum > group.totalCycles) {
    throw new Error(`Cycle number must be between 1 and ${group.totalCycles}.`);
  }
  if (!member || member.status !== 'active') {
    throw new Error('Select an active enrolled member as the cycle recipient.');
  }
  if (!isValidIsoDate(scheduledDate)) {
    throw new Error('Select a valid scheduled date.');
  }

  const sameCycleDup = existingRecipients.find(
    (r) => r.groupId === group.id && Number(r.cycleNumber) === cycleNum
  );
  if (sameCycleDup) {
    throw new Error(
      `Cycle ${cycleNum} of ${group.name} already has designated recipient ${sameCycleDup.recipientName}.`
    );
  }

  const priorReceipt = existingRecipients.find(
    (r) => r.groupId === group.id && r.recipientId === member.id
  );
  if (priorReceipt) {
    throw new Error(
      `${member.fullName} was already designated for Cycle ${priorReceipt.cycleNumber} in ${group.name}.`
    );
  }

  const nextSeq =
    existingRecipients.reduce((max, r) => {
      const n = Number(String(r.id || '').replace(/\D/g, ''));
      return Number.isFinite(n) ? Math.max(max, n) : max;
    }, 700) + 1;

  return {
    id: `RCP-${nextSeq}`,
    groupId: group.id,
    groupName: group.name,
    cycleNumber: cycleNum,
    recipientId: member.id,
    recipientName: member.fullName,
    recipientPhone: member.phone,
    scheduledDate,
    potAmount: group.chitAmount,
    recipientStatus: 'confirmed',
    selectionRule: group.rules?.recipientSelectionRule || 'predefined_rotation',
    notes: String(notes || '').trim(),
    changeHistory: [
      {
        id: `RCH-${Date.now()}`,
        action: 'Recipient designated',
        reason: 'Initial cycle assignment per group rule',
        actor: assignedBy,
        timestamp: nowIso,
      },
    ],
    createdAt: nowIso,
  };
}

/**
 * Authorized change of an existing Friendship Chit recipient with mandatory reason.
 */
export function updateFriendshipRecipientRecord({
  recipientRecord,
  newMember,
  reason,
  existingRecipients = [],
  updatedBy = 'Organizer Admin',
  nowIso = new Date().toISOString(),
}) {
  if (!recipientRecord) throw new Error('Recipient record not found.');
  if (!newMember || newMember.status !== 'active') {
    throw new Error('Replacement recipient must be an active member.');
  }
  const trimmedReason = String(reason || '').trim();
  if (trimmedReason.length < 5) {
    throw new Error('Provide an authorization reason (at least 5 characters) to change recipient.');
  }

  const priorOtherCycle = existingRecipients.find(
    (r) =>
      r.id !== recipientRecord.id &&
      r.groupId === recipientRecord.groupId &&
      r.recipientId === newMember.id
  );
  if (priorOtherCycle) {
    throw new Error(
      `${newMember.fullName} is already designated for Cycle ${priorOtherCycle.cycleNumber}.`
    );
  }

  return {
    ...recipientRecord,
    recipientId: newMember.id,
    recipientName: newMember.fullName,
    recipientPhone: newMember.phone,
    changeHistory: [
      {
        id: `RCH-${Date.now()}`,
        action: `Changed from ${recipientRecord.recipientName} to ${newMember.fullName}`,
        reason: trimmedReason,
        actor: updatedBy,
        timestamp: nowIso,
      },
      ...(recipientRecord.changeHistory || []),
    ],
  };
}

/**
 * Generate a Pending Payout record from a completed Auction or Friendship Recipient.
 * Never marks payout as disbursed automatically.
 */
export function generatePayoutFromSource({
  sourceType, // 'auction' | 'friendship'
  sourceRecord,
  dueDate,
  existingPayouts = [],
  createdBy = 'Organizer Admin',
  nowIso = new Date().toISOString(),
}) {
  if (!sourceRecord) throw new Error('Source auction or recipient record is required.');

  if (sourceType === 'auction') {
    if (sourceRecord.status !== 'completed' || !sourceRecord.calculationSnapshot) {
      throw new Error('Payout can only be generated from a completed auction.');
    }
  } else if (sourceType === 'friendship') {
    if (!sourceRecord.recipientId) {
      throw new Error('Friendship cycle must have a designated recipient.');
    }
  } else {
    throw new Error('Invalid payout source type.');
  }

  const existingNonFailed = existingPayouts.find(
    (p) =>
      p.groupId === sourceRecord.groupId &&
      Number(p.cycleNumber) === Number(sourceRecord.cycleNumber) &&
      p.status !== 'failed'
  );
  if (existingNonFailed) {
    throw new Error(
      `Payout ${existingNonFailed.id} (${existingNonFailed.status}) already exists for ${sourceRecord.groupName} Cycle ${sourceRecord.cycleNumber}.`
    );
  }

  const nextSeq =
    existingPayouts.reduce((max, p) => {
      const n = Number(String(p.id || '').replace(/\D/g, ''));
      return Number.isFinite(n) ? Math.max(max, n) : max;
    }, 300) + 1;

  const snap = sourceRecord.calculationSnapshot;
  const grossAmount =
    sourceType === 'auction'
      ? snap.inputs.chitAmount
      : Number(sourceRecord.potAmount);
  const commissionAndDeductions =
    sourceType === 'auction'
      ? fromPaise(
          toPaise(snap.inputs.winningBidDiscount) + toPaise(snap.inputs.deductions)
        )
      : 0;
  const netPayableAmount =
    sourceType === 'auction'
      ? snap.outputs.netPayableAmount
      : Number(sourceRecord.potAmount);

  return {
    id: `PAY-${nextSeq}`,
    sourceType,
    sourceId: sourceRecord.id,
    groupId: sourceRecord.groupId,
    groupName: sourceRecord.groupName,
    cycleNumber: sourceRecord.cycleNumber,
    recipientId: sourceType === 'auction' ? sourceRecord.winnerId : sourceRecord.recipientId,
    recipientName:
      sourceType === 'auction' ? sourceRecord.winnerName : sourceRecord.recipientName,
    grossAmount,
    commissionAndDeductions,
    amount: netPayableAmount,
    netPayableAmount,
    paymentMethod: null,
    referenceNumber: '',
    payoutDate: null,
    dueDate: dueDate || sourceRecord.auctionDate || sourceRecord.scheduledDate || nowIso.slice(0, 10),
    status: 'pending',
    failureReason: '',
    attemptHistory: [
      {
        id: `PA-${Date.now()}`,
        status: 'pending',
        note: `Payout generated from ${
          sourceType === 'auction' ? `Auction ${sourceRecord.id}` : `Recipient ${sourceRecord.id}`
        }`,
        actor: createdBy,
        timestamp: nowIso,
      },
    ],
    createdAt: nowIso,
  };
}

export function approvePayoutRecord({
  payout,
  approvedBy = 'Organizer Admin',
  nowIso = new Date().toISOString(),
}) {
  if (!payout) throw new Error('Payout record not found.');
  if (payout.status !== 'pending') {
    throw new Error(`Only pending payouts can be approved (current status: ${payout.status}).`);
  }

  return {
    ...payout,
    status: 'approved',
    approvedBy,
    approvedAt: nowIso,
    attemptHistory: [
      {
        id: `PA-${Date.now()}`,
        status: 'approved',
        note: 'Approved for disbursement by organizer',
        actor: approvedBy,
        timestamp: nowIso,
      },
      ...(payout.attemptHistory || []),
    ],
  };
}

export function confirmPayoutDisbursement({
  payout,
  paymentMethod,
  referenceNumber,
  payoutDate,
  notes = '',
  confirmedBy = 'Organizer Admin',
  nowIso = new Date().toISOString(),
}) {
  if (!payout) throw new Error('Payout record not found.');
  if (payout.status !== 'approved') {
    throw new Error('Payout must be approved before confirming disbursement.');
  }
  if (!PAYOUT_METHODS.includes(paymentMethod)) {
    throw new Error('Select a valid payout payment method.');
  }
  const trimmedRef = String(referenceNumber || '').trim();
  if (paymentMethod !== 'Cash' && !trimmedRef) {
    throw new Error(`Payment reference is required for ${paymentMethod}.`);
  }
  if (!isValidIsoDate(payoutDate)) {
    throw new Error('Provide a valid disbursement date.');
  }

  return {
    ...payout,
    status: 'disbursed',
    paymentMethod,
    referenceNumber: trimmedRef || `CASH-${payout.id}`,
    payoutDate,
    disbursedBy: confirmedBy,
    disbursedAt: nowIso,
    notes: String(notes || '').trim(),
    attemptHistory: [
      {
        id: `PA-${Date.now()}`,
        status: 'disbursed',
        note: `Disbursed via ${paymentMethod} (${trimmedRef || 'Cash'}) on ${payoutDate}`,
        actor: confirmedBy,
        timestamp: nowIso,
      },
      ...(payout.attemptHistory || []),
    ],
  };
}

export function markPayoutFailedRecord({
  payout,
  failureReason,
  actor = 'Organizer Admin',
  nowIso = new Date().toISOString(),
}) {
  if (!payout) throw new Error('Payout record not found.');
  if (payout.status === 'disbursed') {
    throw new Error('Disbursed payouts cannot be marked failed.');
  }
  const trimmed = String(failureReason || '').trim();
  if (trimmed.length < 5) {
    throw new Error('Provide a failure reason (at least 5 characters).');
  }

  return {
    ...payout,
    status: 'failed',
    failureReason: trimmed,
    attemptHistory: [
      {
        id: `PA-${Date.now()}`,
        status: 'failed',
        note: `Failed: ${trimmed}`,
        actor,
        timestamp: nowIso,
      },
      ...(payout.attemptHistory || []),
    ],
  };
}

export function retryFailedPayoutRecord({
  payout,
  actor = 'Organizer Admin',
  nowIso = new Date().toISOString(),
}) {
  if (!payout) throw new Error('Payout record not found.');
  if (payout.status !== 'failed') {
    throw new Error('Only failed payouts can be retried.');
  }

  return {
    ...payout,
    status: 'pending',
    failureReason: '',
    attemptHistory: [
      {
        id: `PA-${Date.now()}`,
        status: 'pending',
        note: 'Re-queued as Pending for re-approval and retry',
        actor,
        timestamp: nowIso,
      },
      ...(payout.attemptHistory || []),
    ],
  };
}
