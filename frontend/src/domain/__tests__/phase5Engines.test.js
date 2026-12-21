import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAuctionCorrectionRecord,
  approvePayoutRecord,
  assignFriendshipRecipientRecord,
  calculateAuctionBreakdown,
  confirmPayoutDisbursement,
  createAuctionCycleRecord,
  evaluateAuctionEligibility,
  finalizeAuctionRecord,
  generateDividendRecord,
  generatePayoutFromSource,
  markPayoutFailedRecord,
  retryFailedPayoutRecord,
  updateFriendshipRecipientRecord,
} from '../auctionDividendEngine.js';
import {
  advanceSimulatedNotification,
  cancelQueuedNotification,
  queueSimulatedNotification,
  renderNotificationTemplate,
  retryFailedNotification,
} from '../notificationEngine.js';

function makeFixtures() {
  const members = [
    { id: 'MEM-01', fullName: 'Raghavendra Rao', phone: '+91 98450 21490', status: 'active' },
    { id: 'MEM-02', fullName: 'Meenakshi Sundaram', phone: '+91 98401 77312', status: 'active' },
    { id: 'MEM-03', fullName: 'Karthik Subramanian', phone: '+91 99001 44589', status: 'active' },
    { id: 'MEM-12', fullName: 'Kavitha Balasubramanian', phone: '+91 97890 44123', status: 'inactive' },
  ];

  const auctionGroup = {
    id: 'GRP-101',
    name: 'Lakshmi Gold 5L',
    type: 'Auction',
    chitAmount: 500000,
    memberCount: 20,
    monthlyInstallment: 25000,
    totalCycles: 20,
    rules: {
      commissionType: 'percentage_of_chit',
      commissionValue: 5,
      dividendDistributionRule: 'equal_all_members',
      roundingRule: 'nearest_rupee',
      remainderHandling: 'carry_forward_pool',
      winnerEligibility: 'non_prized_and_no_overdue',
      cooldownCycles: 0,
    },
  };

  const friendshipGroup = {
    id: 'GRP-103',
    name: 'Cauvery Friends 2L',
    type: 'Friendship',
    chitAmount: 200000,
    memberCount: 10,
    monthlyInstallment: 20000,
    totalCycles: 10,
    rules: {
      recipientSelectionRule: 'predefined_rotation',
    },
  };

  const enrollments = [
    { id: 'ENR-1', groupId: 'GRP-101', memberId: 'MEM-01', status: 'active' },
    { id: 'ENR-2', groupId: 'GRP-101', memberId: 'MEM-02', status: 'active' },
    { id: 'ENR-3', groupId: 'GRP-101', memberId: 'MEM-03', status: 'active' },
    { id: 'ENR-4', groupId: 'GRP-101', memberId: 'MEM-12', status: 'active' },
    { id: 'ENR-5', groupId: 'GRP-103', memberId: 'MEM-02', status: 'active' },
    { id: 'ENR-6', groupId: 'GRP-103', memberId: 'MEM-03', status: 'active' },
  ];

  const schedules = [
    {
      id: 'SCH-OVERDUE-1',
      groupId: 'GRP-101',
      memberId: 'MEM-01',
      expectedAmount: 21500,
      allocatedAmount: 0,
      remainingBalance: 21500,
      status: 'overdue',
    },
  ];

  const completedPriorAuction = {
    id: 'AUC-399',
    groupId: 'GRP-101',
    cycleNumber: 6,
    status: 'completed',
    winnerId: 'MEM-02',
  };

  return {
    members,
    auctionGroup,
    friendshipGroup,
    enrollments,
    schedules,
    completedPriorAuction,
  };
}

describe('Phase 5 Engines — Auctions, Dividends, Recipients, Payouts & Notifications', () => {
  it('1. Evaluates auction eligibility with explicit reasons for inactive, overdue, and prior winners', () => {
    const { members, auctionGroup, enrollments, schedules, completedPriorAuction } = makeFixtures();

    const rows = evaluateAuctionEligibility({
      group: auctionGroup,
      cycleNumber: 8,
      members,
      enrollments,
      auctions: [completedPriorAuction],
      schedules,
    });

    const m1 = rows.find((r) => r.memberId === 'MEM-01');
    const m2 = rows.find((r) => r.memberId === 'MEM-02');
    const m3 = rows.find((r) => r.memberId === 'MEM-03');
    const m12 = rows.find((r) => r.memberId === 'MEM-12');

    assert.equal(m1.eligible, false);
    assert.ok(m1.reasons[0].includes('overdue'));
    assert.equal(m2.eligible, false);
    assert.ok(m2.reasons[0].includes('Already won Cycle 6'));
    assert.equal(m3.eligible, true);
    assert.equal(m12.eligible, false);
    assert.ok(m12.reasons[0].includes('Inactive'));
  });

  it('2. Enforces configured cooldown cycles under repeat-eligible rules', () => {
    const { members, auctionGroup, enrollments, completedPriorAuction } = makeFixtures();
    const cooldownGroup = {
      ...auctionGroup,
      rules: {
        ...auctionGroup.rules,
        winnerEligibility: 'any_active_member',
        cooldownCycles: 2,
      },
    };

    // Cycle 7 is 1 cycle after Cycle 6 win -> still in 2-cycle cooldown
    const cycle7 = evaluateAuctionEligibility({
      group: cooldownGroup,
      cycleNumber: 7,
      members,
      enrollments,
      auctions: [completedPriorAuction],
      schedules: [],
    });
    const m2Cycle7 = cycle7.find((r) => r.memberId === 'MEM-02');
    assert.equal(m2Cycle7.eligible, false);
    assert.ok(m2Cycle7.reasons[0].includes('cooldown'));

    // Cycle 9 is 3 cycles after Cycle 6 win -> cooldown elapsed
    const cycle9 = evaluateAuctionEligibility({
      group: cooldownGroup,
      cycleNumber: 9,
      members,
      enrollments,
      auctions: [completedPriorAuction],
      schedules: [],
    });
    assert.equal(cycle9.find((r) => r.memberId === 'MEM-02').eligible, true);
  });

  it('3, 5 & 6. Computes percentage commission, net dividend pool, and equal distribution', () => {
    const { auctionGroup } = makeFixtures();
    const res = calculateAuctionBreakdown({
      group: auctionGroup,
      winningBidDiscount: 95000,
    });

    assert.equal(res.valid, true);
    assert.equal(res.outputs.commissionAmount, 25000); // 5% of 5,00,000
    assert.equal(res.outputs.netDividendPool, 70000); // 95,000 - 25,000
    assert.equal(res.outputs.dividendPerMember, 3500); // 70,000 / 20
    assert.equal(res.outputs.totalDistributed, 70000);
    assert.equal(res.outputs.unallocatedRemainder, 0);
    assert.equal(res.outputs.grossWinnerAmount, 405000);
    assert.equal(res.outputs.netPayableAmount, 405000);
  });

  it('4. Computes flat per-cycle commission accurately', () => {
    const { auctionGroup } = makeFixtures();
    const flatGroup = {
      ...auctionGroup,
      rules: {
        ...auctionGroup.rules,
        commissionType: 'flat_per_cycle',
        commissionValue: 12000,
        dividendDistributionRule: 'non_prized_members_only',
      },
    };

    const res = calculateAuctionBreakdown({
      group: flatGroup,
      winningBidDiscount: 69000,
      priorPrizedCount: 0, // 20 - 0 - 1 = 19 non-prized
    });

    assert.equal(res.valid, true);
    assert.equal(res.outputs.commissionAmount, 12000);
    assert.equal(res.outputs.netDividendPool, 57000);
    assert.equal(res.inputs.recipientCount, 19);
    assert.equal(res.outputs.dividendPerMember, 3000);
    assert.equal(res.outputs.unallocatedRemainder, 0);
  });

  it('7 & 8. Applies configured floor/nearest/ceil rounding and tracks unallocated remainder', () => {
    const { auctionGroup } = makeFixtures();

    // Net pool = 70,015 across 20 members -> exact ₹3,500.75
    const floorGroup = {
      ...auctionGroup,
      rules: { ...auctionGroup.rules, roundingRule: 'floor_rupee' },
    };
    const floorRes = calculateAuctionBreakdown({
      group: floorGroup,
      winningBidDiscount: 95015,
    });
    assert.equal(floorRes.outputs.dividendPerMember, 3500);
    assert.equal(floorRes.outputs.totalDistributed, 70000);
    assert.equal(floorRes.outputs.unallocatedRemainder, 15);

    // 70,008 / 20 = 3,500.40 -> nearest_rupee rounds to 3,500 with +₹8 carried forward
    const nearestCarryRes = calculateAuctionBreakdown({
      group: auctionGroup, // nearest_rupee + carry_forward_pool
      winningBidDiscount: 95008,
    });
    assert.equal(nearestCarryRes.valid, true);
    assert.equal(nearestCarryRes.outputs.dividendPerMember, 3500);
    assert.equal(nearestCarryRes.outputs.totalDistributed, 70000);
    assert.equal(nearestCarryRes.outputs.unallocatedRemainder, 8);

    // 70,015 / 20 = 3,500.75 -> nearest_rupee rounds up to 3,501 (70,020 > 70,015):
    // blocked under carry_forward_pool, allowed under organizer_adjustment (-₹5)
    const nearestBlocked = calculateAuctionBreakdown({
      group: auctionGroup,
      winningBidDiscount: 95015,
    });
    assert.equal(nearestBlocked.valid, false);

    const nearestAdjusted = calculateAuctionBreakdown({
      group: {
        ...auctionGroup,
        rules: { ...auctionGroup.rules, remainderHandling: 'organizer_adjustment' },
      },
      winningBidDiscount: 95015,
    });
    assert.equal(nearestAdjusted.valid, true);
    assert.equal(nearestAdjusted.outputs.dividendPerMember, 3501);
    assert.equal(nearestAdjusted.outputs.totalDistributed, 70020);
    assert.equal(nearestAdjusted.outputs.unallocatedRemainder, -5);

    // Ceil under organizer_adjustment absorbs deficit cleanly
    const ceilAdjustedGroup = {
      ...auctionGroup,
      rules: {
        ...auctionGroup.rules,
        roundingRule: 'ceil_rupee',
        remainderHandling: 'organizer_adjustment',
      },
    };
    const ceilRes = calculateAuctionBreakdown({
      group: ceilAdjustedGroup,
      winningBidDiscount: 95001,
    });
    assert.equal(ceilRes.valid, true);
    assert.equal(ceilRes.outputs.dividendPerMember, 3501);
    assert.equal(ceilRes.outputs.unallocatedRemainder, -19);
  });

  it('9 & 10. Rejects invalid auction values, incomplete rules, and negative pool/payout results', () => {
    const { auctionGroup } = makeFixtures();

    // Incomplete rules
    const incomplete = calculateAuctionBreakdown({
      group: { ...auctionGroup, rules: {} },
      winningBidDiscount: 50000,
    });
    assert.equal(incomplete.valid, false);
    assert.equal(incomplete.requiresConfiguration, true);

    // Discount >= chitAmount
    const tooHigh = calculateAuctionBreakdown({
      group: auctionGroup,
      winningBidDiscount: 500000,
    });
    assert.equal(tooHigh.valid, false);

    // Commission > discount -> negative dividend pool blocked
    const negativePool = calculateAuctionBreakdown({
      group: auctionGroup, // 5% = 25,000
      winningBidDiscount: 20000,
    });
    assert.equal(negativePool.valid, false);
    assert.ok(negativePool.errors[0].includes('negative'));

    // Deductions > gross winner pot -> negative net payout blocked
    const negativePayout = calculateAuctionBreakdown({
      group: auctionGroup,
      winningBidDiscount: 95000,
      deductions: 450000,
    });
    assert.equal(negativePayout.valid, false);
    assert.ok(negativePayout.errors[0].includes('negative'));
  });

  it('11. Prevents duplicate auction cycles for the same group and cycle', () => {
    const { auctionGroup } = makeFixtures();
    const auc1 = createAuctionCycleRecord({
      group: auctionGroup,
      cycleNumber: 8,
      auctionDate: '2026-12-21',
      existingAuctions: [],
    });

    assert.throws(
      () =>
        createAuctionCycleRecord({
          group: auctionGroup,
          cycleNumber: 8,
          auctionDate: '2026-12-22',
          existingAuctions: [auc1],
        }),
      /already has an active\/completed auction/i
    );
  });

  it('12. Generates dividend record from completed auction and prevents duplicate generation', () => {
    const { auctionGroup, members } = makeFixtures();
    const openAuc = createAuctionCycleRecord({
      group: auctionGroup,
      cycleNumber: 8,
      auctionDate: '2026-12-21',
    });
    const completedAuc = finalizeAuctionRecord({
      auction: openAuc,
      group: auctionGroup,
      winnerMember: members[2], // MEM-03
      winningBidDiscount: 95000,
    });

    const div1 = generateDividendRecord({ auction: completedAuc, existingDividends: [] });
    assert.equal(div1.dividendPool, 70000);
    assert.equal(div1.dividendPerMember, 3500);
    assert.equal(div1.allocationStatus, 'pending_review');

    assert.throws(
      () => generateDividendRecord({ auction: completedAuc, existingDividends: [div1] }),
      /already exists/i
    );
  });

  it('13 & 14. Friendship recipient assignment prevents duplicate cycles and tracks authorized changes', () => {
    const { friendshipGroup, members } = makeFixtures();
    const r1 = assignFriendshipRecipientRecord({
      group: friendshipGroup,
      cycleNumber: 4,
      member: members[2], // MEM-03
      scheduledDate: '2026-12-22',
      existingRecipients: [],
    });
    assert.equal(r1.recipientName, 'Karthik Subramanian');

    // Duplicate same cycle
    assert.throws(
      () =>
        assignFriendshipRecipientRecord({
          group: friendshipGroup,
          cycleNumber: 4,
          member: members[1],
          scheduledDate: '2026-12-22',
          existingRecipients: [r1],
        }),
      /already has designated recipient/i
    );

    // Same member already designated in earlier cycle
    assert.throws(
      () =>
        assignFriendshipRecipientRecord({
          group: friendshipGroup,
          cycleNumber: 5,
          member: members[2],
          scheduledDate: '2027-01-22',
          existingRecipients: [r1],
        }),
      /already designated for Cycle 4/i
    );

    // Authorized change requires reason and preserves history
    const updated = updateFriendshipRecipientRecord({
      recipientRecord: r1,
      newMember: members[1],
      reason: 'Member requested cycle swap due to medical travel',
      existingRecipients: [r1],
    });
    assert.equal(updated.recipientId, 'MEM-02');
    assert.equal(updated.changeHistory.length, 2);
  });

  it('15, 16, 17 & 18. Enforces payout lifecycle: pending -> approved -> disbursed, plus failed & retry history', () => {
    const { auctionGroup, members } = makeFixtures();
    const openAuc = createAuctionCycleRecord({
      group: auctionGroup,
      cycleNumber: 8,
      auctionDate: '2026-12-21',
    });
    const completedAuc = finalizeAuctionRecord({
      auction: openAuc,
      group: auctionGroup,
      winnerMember: members[2],
      winningBidDiscount: 95000,
      deductions: 5000,
    });

    const payout = generatePayoutFromSource({
      sourceType: 'auction',
      sourceRecord: completedAuc,
      existingPayouts: [],
    });
    assert.equal(payout.status, 'pending'); // never auto-disbursed
    assert.equal(payout.netPayableAmount, 400000);

    // Cannot disburse before approval
    assert.throws(
      () =>
        confirmPayoutDisbursement({
          payout,
          paymentMethod: 'Bank transfer',
          referenceNumber: 'NEFT-123',
          payoutDate: '2026-12-21',
        }),
      /must be approved/i
    );

    // Mark failed -> preserve attemptHistory -> retry back to pending -> approve -> disburse
    const failed = markPayoutFailedRecord({
      payout,
      failureReason: 'Beneficiary IFSC validation failed',
    });
    assert.equal(failed.status, 'failed');
    assert.equal(failed.attemptHistory.length, 2);

    const retried = retryFailedPayoutRecord({ payout: failed });
    assert.equal(retried.status, 'pending');
    assert.equal(retried.attemptHistory.length, 3);

    const approved = approvePayoutRecord({ payout: retried });
    assert.equal(approved.status, 'approved');

    const disbursed = confirmPayoutDisbursement({
      payout: approved,
      paymentMethod: 'Bank transfer',
      referenceNumber: 'NEFT-990011',
      payoutDate: '2026-12-22',
    });
    assert.equal(disbursed.status, 'disbursed');
    assert.equal(disbursed.referenceNumber, 'NEFT-990011');
    assert.equal(disbursed.attemptHistory.length, 5);
  });

  it('19, 20, 21 & 22. Simulated Notification Center queue, dedupe, failure retry, and cancel', () => {
    const { members, auctionGroup } = makeFixtures();
    const msg = renderNotificationTemplate({
      category: 'upcoming_due',
      memberName: members[0].fullName,
      groupName: auctionGroup.name,
      cycleNumber: 8,
      dueDate: '2026-12-24',
    });
    assert.ok(msg.includes('Raghavendra Rao'));

    const n1 = queueSimulatedNotification({
      category: 'upcoming_due',
      channel: 'SMS',
      member: members[0],
      group: auctionGroup,
      contextKey: 'cycle-8',
      message: msg,
      existingQueue: [],
    });
    assert.equal(n1.status, 'queued');
    assert.equal(n1.simulated, true);

    // Duplicate prevention
    assert.throws(
      () =>
        queueSimulatedNotification({
          category: 'upcoming_due',
          channel: 'SMS',
          member: members[0],
          group: auctionGroup,
          contextKey: 'cycle-8',
          message: msg,
          existingQueue: [n1],
        }),
      /Duplicate queue prevented/i
    );

    // Simulate failure -> retry
    const failed = advanceSimulatedNotification({
      notification: n1,
      targetStatus: 'failed',
      failureReason: 'Simulated gateway timeout',
    });
    assert.equal(failed.status, 'failed');

    const retried = retryFailedNotification({ notification: failed });
    assert.equal(retried.status, 'queued');
    assert.equal(retried.retryCount, 1);

    // Cancel queued
    const cancelled = cancelQueuedNotification({
      notification: retried,
      reason: 'Member already paid in person',
    });
    assert.equal(cancelled.status, 'cancelled');
    assert.equal(cancelled.attemptHistory.length, 4);
  });

  it('23. Completed auction correction preserves correction history and prior calculation inputs', () => {
    const { auctionGroup, members } = makeFixtures();
    const openAuc = createAuctionCycleRecord({
      group: auctionGroup,
      cycleNumber: 8,
      auctionDate: '2026-12-21',
    });
    const completedAuc = finalizeAuctionRecord({
      auction: openAuc,
      group: auctionGroup,
      winnerMember: members[2],
      winningBidDiscount: 95000,
    });

    const corrected = applyAuctionCorrectionRecord({
      auction: completedAuc,
      group: auctionGroup,
      winnerMember: members[2],
      winningBidDiscount: 85000,
      reason: 'Clerical typo on recorded discount bid sheet',
    });

    assert.equal(corrected.winningBidDiscount, 85000);
    assert.equal(corrected.correctionHistory.length, 1);
    assert.equal(corrected.correctionHistory[0].previousDiscount, 95000);
    assert.equal(corrected.correctionHistory[0].nextDiscount, 85000);
  });
});
