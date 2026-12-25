/**
 * Pure Financial & Operational Report Builders (Phase 6).
 * All calculations use integer paise and preserved historical snapshots.
 */

import {
  fromPaise,
  getReversalForTransaction,
  getValidAllocatedAmount,
  toPaise,
} from './financialLedger.js';

/**
 * A. Collection Report
 */
export function buildCollectionReport({
  schedules = [],
  filters = {},
}) {
  const {
    month = 'all',
    year = 'all',
    dateFrom = '',
    dateTo = '',
    groupId = 'all',
    memberId = 'all',
    status = 'all',
  } = filters;

  const rows = schedules.filter((sch) => {
    const due = String(sch.dueDate || '');
    if (month !== 'all' && !due.startsWith(month)) return false;
    if (year !== 'all' && !due.startsWith(`${year}-`)) return false;
    if (dateFrom && due < dateFrom) return false;
    if (dateTo && due > dateTo) return false;
    if (groupId !== 'all' && sch.groupId !== groupId) return false;
    if (memberId !== 'all' && sch.memberId !== memberId) return false;
    if (status !== 'all' && sch.status !== status) return false;
    return true;
  });

  const expectedPaise = rows.reduce((s, r) => s + toPaise(r.expectedAmount), 0);
  const collectedPaise = rows.reduce((s, r) => s + toPaise(r.allocatedAmount), 0);
  const outstandingPaise = rows.reduce((s, r) => s + toPaise(r.remainingBalance), 0);
  const overduePaise = rows
    .filter((r) => r.status === 'overdue')
    .reduce((s, r) => s + toPaise(r.remainingBalance), 0);

  const partialCount = rows.filter((r) => r.status === 'partial').length;
  const paidCount = rows.filter((r) => r.status === 'paid').length;
  const recoveryPct =
    expectedPaise > 0 ? Number(((collectedPaise / expectedPaise) * 100).toFixed(1)) : 0;

  return {
    summary: {
      rowCount: rows.length,
      expected: fromPaise(expectedPaise),
      collected: fromPaise(collectedPaise),
      outstanding: fromPaise(outstandingPaise),
      overdue: fromPaise(overduePaise),
      partialCount,
      paidCount,
      recoveryPct,
    },
    rows,
  };
}

/**
 * B. Member Statement (opening balance, period activity, closing balance)
 */
export function buildMemberStatement({
  memberId,
  members = [],
  groups = [],
  enrollments = [],
  schedules = [],
  initialObligations = [],
  transactions = [],
  allocations = [],
  dividends = [],
  payouts = [],
  dateFrom = '',
  dateTo = '',
}) {
  const member = members.find((m) => m.id === memberId) || null;
  if (!member) return null;

  const memberEnrollments = enrollments.filter((e) => e.memberId === memberId && e.status === 'active');
  const participatingGroups = memberEnrollments
    .map((e) => groups.find((g) => g.id === e.groupId))
    .filter(Boolean);
  const groupIds = new Set(participatingGroups.map((g) => g.id));

  const memberSchedules = schedules.filter((s) => s.memberId === memberId);
  const memberInitials = initialObligations.filter((o) => o.memberId === memberId);
  const allMemberObs = [...memberSchedules, ...memberInitials];

  const memberTransactions = transactions.filter((t) => t.memberId === memberId);
  const memberTxIds = new Set(memberTransactions.map((t) => t.id));
  const memberAllocations = allocations.filter((a) => memberTxIds.has(a.transactionId));
  const memberReversals = memberTransactions.filter((t) => t.transactionType === 'reversal');

  // Opening balance: obligations due before dateFrom minus allocations created before dateFrom
  let openingBalance = 0;
  if (dateFrom) {
    const priorObsPaise = allMemberObs
      .filter((o) => String(o.dueDate || '') < dateFrom)
      .reduce((s, o) => s + toPaise(o.expectedAmount), 0);
    const priorAllocPaise = memberAllocations
      .filter((a) => String(a.createdAt || '').slice(0, 10) < dateFrom)
      .reduce((s, a) => s + toPaise(a.allocatedAmount), 0);
    openingBalance = Math.max(0, fromPaise(priorObsPaise - priorAllocPaise));
  }

  const inRange = (isoStr) => {
    const d = String(isoStr || '').slice(0, 10);
    if (dateFrom && d < dateFrom) return false;
    if (dateTo && d > dateTo) return false;
    return true;
  };

  const periodSchedules = memberSchedules.filter((s) => inRange(s.dueDate));
  const periodInitials = memberInitials.filter((o) => inRange(o.dueDate));
  const periodTransactions = memberTransactions.filter((t) =>
    inRange(t.paymentDate || t.receivedAt)
  );

  const periodChargesPaise = [...periodSchedules, ...periodInitials].reduce(
    (s, o) => s + toPaise(o.expectedAmount),
    0
  );
  const periodPaymentsPaise = periodTransactions.reduce((s, t) => {
    if (t.transactionType === 'receipt') return s + toPaise(t.amount);
    if (t.transactionType === 'reversal') return s - toPaise(t.amount);
    return s;
  }, 0);

  const totalOutstandingPaise = allMemberObs.reduce(
    (s, o) => s + toPaise(o.remainingBalance),
    0
  );

  const relevantDividends = dividends.filter((d) => groupIds.has(d.groupId));
  const memberPayouts = payouts.filter((p) => p.recipientId === memberId);

  return {
    member,
    participatingGroups,
    openingBalance,
    periodCharges: fromPaise(periodChargesPaise),
    periodNetPayments: fromPaise(periodPaymentsPaise),
    closingBalance: fromPaise(totalOutstandingPaise),
    installmentObligations: periodSchedules,
    initialObligations: periodInitials,
    transactions: periodTransactions,
    allocations: memberAllocations,
    reversals: memberReversals,
    dividends: relevantDividends,
    payouts: memberPayouts,
  };
}

/**
 * C. Group Financial Report (distinguishes Auction vs Friendship Chits cleanly)
 */
export function buildGroupFinancialReport({
  groupId = 'all',
  groups = [],
  enrollments = [],
  schedules = [],
  initialObligations = [],
  auctions = [],
  friendshipRecipients = [],
  dividends = [],
  payouts = [],
}) {
  const targetGroups = groupId === 'all' ? groups : groups.filter((g) => g.id === groupId);

  const rows = targetGroups.map((grp) => {
    const grpSchedules = schedules.filter((s) => s.groupId === grp.id);
    const grpInitials = initialObligations.filter((o) => o.groupId === grp.id);
    const grpAuctions = auctions.filter((a) => a.groupId === grp.id);
    const grpRecipients = friendshipRecipients.filter((r) => r.groupId === grp.id);
    const grpDividends = dividends.filter((d) => d.groupId === grp.id);
    const grpPayouts = payouts.filter((p) => p.groupId === grp.id);
    const assignedMembers = enrollments.filter(
      (e) => e.groupId === grp.id && e.status === 'active'
    ).length;

    const expectedPaise = grpSchedules.reduce((s, r) => s + toPaise(r.expectedAmount), 0);
    const collectedPaise = grpSchedules.reduce((s, r) => s + toPaise(r.allocatedAmount), 0);
    const outstandingPaise = grpSchedules.reduce((s, r) => s + toPaise(r.remainingBalance), 0);
    const recoveryPct =
      expectedPaise > 0 ? Number(((collectedPaise / expectedPaise) * 100).toFixed(1)) : 0;

    return {
      group: grp,
      assignedMembers,
      expectedCollections: fromPaise(expectedPaise),
      actualCollections: fromPaise(collectedPaise),
      outstandingObligations: fromPaise(outstandingPaise),
      recoveryPct,
      initialObligationsCount: grpInitials.length,
      initialCollected: fromPaise(
        grpInitials.reduce((s, o) => s + toPaise(o.allocatedAmount), 0)
      ),
      completedAuctionsCount:
        grp.type === 'Auction'
          ? grpAuctions.filter((a) => a.status === 'completed').length
          : null,
      totalDividendPool:
        grp.type === 'Auction'
          ? fromPaise(grpDividends.reduce((s, d) => s + toPaise(d.dividendPool), 0))
          : null,
      designatedRecipientsCount: grp.type === 'Friendship' ? grpRecipients.length : null,
      disbursedPayoutTotal: fromPaise(
        grpPayouts
          .filter((p) => p.status === 'disbursed')
          .reduce((s, p) => s + toPaise(p.netPayableAmount ?? p.amount), 0)
      ),
      pendingPayoutTotal: fromPaise(
        grpPayouts
          .filter((p) => p.status === 'pending' || p.status === 'approved')
          .reduce((s, p) => s + toPaise(p.netPayableAmount ?? p.amount), 0)
      ),
      schedules: grpSchedules,
      initialObligations: grpInitials,
      auctions: grpAuctions,
      recipients: grpRecipients,
      dividends: grpDividends,
      payouts: grpPayouts,
    };
  });

  const summary = {
    groupCount: rows.length,
    expectedCollections: fromPaise(rows.reduce((s, r) => s + toPaise(r.expectedCollections), 0)),
    actualCollections: fromPaise(rows.reduce((s, r) => s + toPaise(r.actualCollections), 0)),
    outstandingObligations: fromPaise(
      rows.reduce((s, r) => s + toPaise(r.outstandingObligations), 0)
    ),
    disbursedPayoutTotal: fromPaise(
      rows.reduce((s, r) => s + toPaise(r.disbursedPayoutTotal), 0)
    ),
  };

  return { summary, rows };
}

/**
 * D. Auction & Dividend Report (strictly uses saved calculationSnapshot)
 */
export function buildAuctionDividendReport({
  auctions = [],
  dividends = [],
  filters = {},
}) {
  const { groupId = 'all', status = 'all' } = filters;
  const divByAuction = new Map(dividends.map((d) => [d.auctionId, d]));

  const rows = auctions
    .filter((a) => {
      if (groupId !== 'all' && a.groupId !== groupId) return false;
      if (status !== 'all' && a.status !== status) return false;
      return true;
    })
    .map((auc) => {
      const snap = auc.calculationSnapshot;
      const div = divByAuction.get(auc.id) || null;
      return {
        auctionId: auc.id,
        groupName: auc.groupName,
        cycleNumber: auc.cycleNumber,
        auctionDate: auc.auctionDate,
        status: auc.status,
        winnerName: auc.winnerName || '—',
        winningBidDiscount: snap ? snap.inputs.winningBidDiscount : auc.winningBidDiscount || 0,
        commissionAmount: snap ? snap.outputs.commissionAmount : auc.commissionAmount || 0,
        dividendPool: snap ? snap.outputs.netDividendPool : auc.dividendPool || 0,
        perMemberAllocation: div
          ? div.dividendPerMember
          : snap?.outputs?.dividendPerMember || 0,
        remainderAmount: div
          ? div.unallocatedRemainder
          : snap?.outputs?.unallocatedRemainder || 0,
        remainderHandling: div
          ? div.remainderHandling
          : snap?.inputs?.remainderHandling || '—',
        correctionCount: (auc.correctionHistory || []).length,
        hasSnapshot: Boolean(snap),
      };
    });

  return {
    summary: {
      totalAuctions: rows.length,
      totalDiscount: fromPaise(rows.reduce((s, r) => s + toPaise(r.winningBidDiscount), 0)),
      totalCommission: fromPaise(rows.reduce((s, r) => s + toPaise(r.commissionAmount), 0)),
      totalDividendPool: fromPaise(rows.reduce((s, r) => s + toPaise(r.dividendPool), 0)),
    },
    rows,
  };
}

/**
 * E. Payout Report (separates pending, approved, disbursed, failed totals)
 */
export function buildPayoutReport({ payouts = [], filters = {} }) {
  const { groupId = 'all', status = 'all' } = filters;

  const rows = payouts
    .filter((p) => {
      if (groupId !== 'all' && p.groupId !== groupId) return false;
      if (status !== 'all' && p.status !== status) return false;
      return true;
    })
    .map((p) => ({
      ...p,
      grossAmount: p.grossAmount ?? p.amount,
      deductions: p.commissionAndDeductions ?? 0,
      netPayableAmount: p.netPayableAmount ?? p.amount,
      failedAttempts: (p.attemptHistory || []).filter((a) => a.status === 'failed').length,
      attemptCount: (p.attemptHistory || []).length,
    }));

  const sumStatus = (st) =>
    fromPaise(
      rows
        .filter((r) => r.status === st)
        .reduce((s, r) => s + toPaise(r.netPayableAmount), 0)
    );

  return {
    summary: {
      totalCount: rows.length,
      pendingTotal: sumStatus('pending'),
      approvedTotal: sumStatus('approved'),
      disbursedTotal: sumStatus('disbursed'),
      failedTotal: sumStatus('failed'),
    },
    rows,
  };
}

/**
 * F. Initial Payment Report (tracks accounting treatment & anti-double-counting)
 */
export function buildInitialPaymentReport({ initialObligations = [], filters = {} }) {
  const { groupId = 'all', treatment = 'all' } = filters;

  const rows = initialObligations.filter((o) => {
    if (groupId !== 'all' && o.groupId !== groupId) return false;
    if (treatment !== 'all' && o.accountingTreatment !== treatment) return false;
    return true;
  });

  return {
    summary: {
      totalCount: rows.length,
      expected: fromPaise(rows.reduce((s, r) => s + toPaise(r.expectedAmount), 0)),
      allocated: fromPaise(rows.reduce((s, r) => s + toPaise(r.allocatedAmount), 0)),
      outstanding: fromPaise(rows.reduce((s, r) => s + toPaise(r.remainingBalance), 0)),
    },
    rows,
  };
}

/**
 * G. Notification Activity Report (explicitly labeled Simulated - Mock)
 */
export function buildNotificationActivityReport({ notificationQueue = [], filters = {} }) {
  const { channel = 'all', status = 'all' } = filters;

  const rows = notificationQueue
    .filter((n) => {
      if (channel !== 'all' && n.channel !== channel) return false;
      if (status !== 'all' && n.status !== status) return false;
      return true;
    })
    .map((n) => ({
      ...n,
      simulatedLabel: 'Simulated (Mock Mode)',
    }));

  return {
    summary: {
      totalCount: rows.length,
      queuedCount: rows.filter((r) => r.status === 'queued' || r.status === 'processing').length,
      simulatedDeliveredCount: rows.filter(
        (r) => r.status === 'sent_simulated' || r.status === 'delivered_simulated'
      ).length,
      failedCount: rows.filter((r) => r.status === 'failed').length,
      cancelledCount: rows.filter((r) => r.status === 'cancelled').length,
    },
    rows,
  };
}

/**
 * Transaction Ledger filter helper (used by TransactionsPage).
 */
export function filterLedgerTransactions(
  transactions = [],
  {
    search = '',
    groupId = 'all',
    paymentMethod = 'all',
    transactionType = 'all',
    reversalFilter = 'all', // 'all' | 'reversed_only' | 'active_only'
    dateFrom = '',
    dateTo = '',
  } = {}
) {
  const q = String(search || '').trim().toLowerCase();

  return transactions.filter((tx) => {
    if (groupId !== 'all' && tx.groupId !== groupId) return false;
    if (paymentMethod !== 'all' && tx.paymentMethod !== paymentMethod) return false;
    if (transactionType !== 'all' && tx.transactionType !== transactionType) return false;

    const hasReversal =
      tx.transactionType === 'reversal' || Boolean(getReversalForTransaction(tx.id, transactions));
    if (reversalFilter === 'reversed_only' && !hasReversal) return false;
    if (reversalFilter === 'active_only' && hasReversal) return false;

    const d = String(tx.paymentDate || tx.receivedAt || '').slice(0, 10);
    if (dateFrom && d < dateFrom) return false;
    if (dateTo && d > dateTo) return false;

    if (q) {
      const hay = `${tx.id} ${tx.receiptNumber} ${tx.memberId} ${tx.memberName} ${
        tx.groupName
      } ${tx.referenceNumber || ''} ${tx.paymentMethod}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });
}

export { getValidAllocatedAmount };
