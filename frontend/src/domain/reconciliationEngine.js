/**
 * Pure Financial Reconciliation & Consistency Verification Engine (Phase 6).
 * Validates all 10 cross-entity invariants without silently mutating broken records.
 */

import {
  getReversalForTransaction,
  getValidAllocatedAmount,
  hydrateObligation,
  toPaise,
  fromPaise,
} from './financialLedger.js';

export function runFinancialReconciliation({
  members = [],
  groups = [],
  schedules = [],
  initialObligations = [],
  transactions = [],
  allocations = [],
  auctions = [],
  friendshipRecipients = [],
  dividends = [],
  payouts = [],
  notificationQueue = [],
  auditLogs = [],
  referenceDate = '2026-12-20',
}) {
  const checks = [];

  // 1. Valid payment allocations do not exceed transaction amounts
  const overAllocatedTxIds = [];
  for (const tx of transactions) {
    if (tx.transactionType !== 'receipt') continue;
    const sumPaise = allocations
      .filter((a) => a.transactionId === tx.id && a.allocationType !== 'reversal')
      .reduce((s, a) => s + toPaise(a.allocatedAmount), 0);
    if (sumPaise > toPaise(tx.amount)) {
      overAllocatedTxIds.push(tx.id);
    }
  }
  checks.push({
    id: 'REC-01',
    name: 'Payment allocations within receipt amount',
    status: overAllocatedTxIds.length === 0 ? 'pass' : 'fail',
    discrepancyCount: overAllocatedTxIds.length,
    entityIds: overAllocatedTxIds,
    explanation:
      overAllocatedTxIds.length === 0
        ? 'Every receipt transaction satisfies Sum(allocations) <= transaction.amount.'
        : `${overAllocatedTxIds.length} receipt transaction(s) have allocations exceeding received cash.`,
  });

  // 2. Reversal allocations do not exceed reversible transaction amount
  const invalidReversalIds = [];
  const receiptMap = new Map(
    transactions.filter((t) => t.transactionType === 'receipt').map((t) => [t.id, t])
  );
  const reversalSumsByOrig = new Map();
  for (const tx of transactions) {
    if (tx.transactionType !== 'reversal') continue;
    const orig = receiptMap.get(tx.reversedTransactionId);
    const revAllocPaise = allocations
      .filter((a) => a.transactionId === tx.id)
      .reduce((s, a) => s + Math.abs(toPaise(a.allocatedAmount)), 0);

    if (!orig) {
      invalidReversalIds.push(tx.id);
      continue;
    }
    const prev = reversalSumsByOrig.get(orig.id) || 0;
    const next = prev + Math.max(revAllocPaise, toPaise(tx.amount));
    reversalSumsByOrig.set(orig.id, next);
    if (next > toPaise(orig.amount)) {
      invalidReversalIds.push(tx.id);
    }
  }
  checks.push({
    id: 'REC-02',
    name: 'Reversal amounts within original reversible amount',
    status: invalidReversalIds.length === 0 ? 'pass' : 'fail',
    discrepancyCount: invalidReversalIds.length,
    entityIds: invalidReversalIds,
    explanation:
      invalidReversalIds.length === 0
        ? 'All compensating reversals are linked to valid receipts and do not over-reverse.'
        : `${invalidReversalIds.length} reversal(s) exceed original receipt amounts or lack a valid origin.`,
  });

  // 3. Reversed transactions retain original history
  const brokenHistoryIds = [];
  for (const tx of transactions) {
    if (tx.transactionType !== 'reversal') continue;
    const orig = receiptMap.get(tx.reversedTransactionId);
    if (!orig) {
      brokenHistoryIds.push(tx.id);
      continue;
    }
    const origAllocs = allocations.filter(
      (a) => a.transactionId === orig.id && a.allocationType !== 'reversal'
    );
    if (origAllocs.length === 0) {
      brokenHistoryIds.push(orig.id);
    }
  }
  checks.push({
    id: 'REC-03',
    name: 'Reversed transactions preserve original history',
    status: brokenHistoryIds.length === 0 ? 'pass' : 'fail',
    discrepancyCount: brokenHistoryIds.length,
    entityIds: brokenHistoryIds,
    explanation:
      brokenHistoryIds.length === 0
        ? 'Original receipt rows and original allocation records remain intact for every reversal.'
        : `${brokenHistoryIds.length} reversed transaction(s) are missing preserved original records.`,
  });

  // 4. Obligation balances match valid allocations
  const allObligations = [...schedules, ...initialObligations];
  const mismatchedObIds = [];
  for (const ob of allObligations) {
    const validAlloc = getValidAllocatedAmount(ob.id, allocations);
    const expectedHydrated = hydrateObligation(ob, allocations, referenceDate);
    if (toPaise(validAlloc) > toPaise(ob.expectedAmount)) {
      mismatchedObIds.push(ob.id);
      continue;
    }
    if (
      ob.allocatedAmount !== undefined &&
      toPaise(ob.allocatedAmount) !== toPaise(expectedHydrated.allocatedAmount)
    ) {
      mismatchedObIds.push(ob.id);
      continue;
    }
    if (
      ob.remainingBalance !== undefined &&
      toPaise(ob.remainingBalance) !== toPaise(expectedHydrated.remainingBalance)
    ) {
      mismatchedObIds.push(ob.id);
    }
  }
  checks.push({
    id: 'REC-04',
    name: 'Obligation balances match valid net allocations',
    status: mismatchedObIds.length === 0 ? 'pass' : 'fail',
    discrepancyCount: mismatchedObIds.length,
    entityIds: mismatchedObIds,
    explanation:
      mismatchedObIds.length === 0
        ? `All ${allObligations.length} installment & initial-payment obligations reconcile exactly.`
        : `${mismatchedObIds.length} obligation(s) have balances out of sync with active allocations.`,
  });

  // 5. Duplicate installment schedules do not exist
  const schKeys = new Set();
  const dupSchIds = [];
  for (const s of schedules) {
    const key = `${s.groupId}::${s.memberId}::${s.cycleNumber}`;
    if (schKeys.has(key)) {
      dupSchIds.push(s.id);
    }
    schKeys.add(key);
  }
  const initKeys = new Set();
  for (const o of initialObligations) {
    const key = `${o.groupId}::${o.memberId}`;
    if (initKeys.has(key)) {
      dupSchIds.push(o.id);
    }
    initKeys.add(key);
  }
  checks.push({
    id: 'REC-05',
    name: 'No duplicate installment or initial obligations',
    status: dupSchIds.length === 0 ? 'pass' : 'fail',
    discrepancyCount: dupSchIds.length,
    entityIds: dupSchIds,
    explanation:
      dupSchIds.length === 0
        ? 'Zero duplicate (group, member, cycle) installment or initial-payment obligations detected.'
        : `${dupSchIds.length} duplicate obligation(s) detected.`,
  });

  // 6. Dividend allocations match saved confirmed auction snapshot
  const auctionMap = new Map(auctions.map((a) => [a.id, a]));
  const divMismatchIds = [];
  for (const div of dividends) {
    const auc = auctionMap.get(div.auctionId);
    const snap = auc?.calculationSnapshot;
    if (!auc || auc.status !== 'completed' || !snap) {
      divMismatchIds.push(div.id);
      continue;
    }
    if (
      toPaise(div.dividendPool) !== toPaise(snap.outputs.netDividendPool) ||
      toPaise(div.dividendPerMember) !== toPaise(snap.outputs.dividendPerMember) ||
      Number(div.eligibleMemberCount) !== Number(snap.inputs.recipientCount)
    ) {
      divMismatchIds.push(div.id);
    }
  }
  checks.push({
    id: 'REC-06',
    name: 'Dividend records match saved auction snapshots',
    status: divMismatchIds.length === 0 ? 'pass' : 'fail',
    discrepancyCount: divMismatchIds.length,
    entityIds: divMismatchIds,
    explanation:
      divMismatchIds.length === 0
        ? `All ${dividends.length} dividend record(s) match their originating auction snapshot.`
        : `${divMismatchIds.length} dividend record(s) diverge from their originating auction snapshot.`,
  });

  // 7. Payout amounts match originating confirmed source records
  const recipientMap = new Map(friendshipRecipients.map((r) => [r.id, r]));
  const payoutMismatchIds = [];
  for (const p of payouts) {
    const payable = p.netPayableAmount ?? p.amount;
    if (p.sourceType === 'auction' && p.sourceId) {
      const auc = auctionMap.get(p.sourceId);
      const snapPayable = auc?.calculationSnapshot?.outputs?.netPayableAmount;
      if (!auc || toPaise(payable) !== toPaise(snapPayable)) {
        payoutMismatchIds.push(p.id);
      }
    } else if (p.sourceType === 'friendship' && p.sourceId) {
      const rec = recipientMap.get(p.sourceId);
      if (!rec || toPaise(payable) !== toPaise(rec.potAmount)) {
        payoutMismatchIds.push(p.id);
      }
    }
  }
  checks.push({
    id: 'REC-07',
    name: 'Payout amounts match confirmed source entitlements',
    status: payoutMismatchIds.length === 0 ? 'pass' : 'fail',
    discrepancyCount: payoutMismatchIds.length,
    entityIds: payoutMismatchIds,
    explanation:
      payoutMismatchIds.length === 0
        ? `All ${payouts.length} payout(s) match their Auction or Friendship source amount.`
        : `${payoutMismatchIds.length} payout(s) do not match their originating source record amount.`,
  });

  // 8. Disbursed payouts have required confirmation details
  const incompleteDisbursementIds = [];
  for (const p of payouts) {
    if (p.status !== 'disbursed') continue;
    const hasMethod = Boolean(p.paymentMethod);
    const hasDate = Boolean(p.payoutDate);
    const hasRef = p.paymentMethod === 'Cash' || Boolean(String(p.referenceNumber || '').trim());
    if (!hasMethod || !hasDate || !hasRef) {
      incompleteDisbursementIds.push(p.id);
    }
  }
  checks.push({
    id: 'REC-08',
    name: 'Disbursed payouts carry full confirmation metadata',
    status: incompleteDisbursementIds.length === 0 ? 'pass' : 'fail',
    discrepancyCount: incompleteDisbursementIds.length,
    entityIds: incompleteDisbursementIds,
    explanation:
      incompleteDisbursementIds.length === 0
        ? 'Every disbursed payout records payment method, date, and reference.'
        : `${incompleteDisbursementIds.length} disbursed payout(s) are missing required confirmation details.`,
  });

  // 9. Receipt numbers (and active non-cash references) are unique
  const seenReceipts = new Set();
  const seenNonCashRefs = new Set();
  const dupReceiptIds = [];
  for (const tx of transactions) {
    if (tx.transactionType !== 'receipt') continue;
    if (seenReceipts.has(tx.receiptNumber)) {
      dupReceiptIds.push(tx.id);
    }
    seenReceipts.add(tx.receiptNumber);

    if (
      tx.paymentMethod !== 'Cash' &&
      !getReversalForTransaction(tx.id, transactions) &&
      tx.referenceNumber
    ) {
      const refKey = String(tx.referenceNumber).trim().toLowerCase();
      if (seenNonCashRefs.has(refKey)) {
        dupReceiptIds.push(tx.id);
      }
      seenNonCashRefs.add(refKey);
    }
  }
  checks.push({
    id: 'REC-09',
    name: 'Unique receipt numbers and non-cash references',
    status: dupReceiptIds.length === 0 ? 'pass' : 'fail',
    discrepancyCount: dupReceiptIds.length,
    entityIds: dupReceiptIds,
    explanation:
      dupReceiptIds.length === 0
        ? 'All receipt numbers and active non-cash references are unique.'
        : `${dupReceiptIds.length} transaction(s) contain duplicate receipt numbers or references.`,
  });

  // 10. Audit events reference existing relevant records
  const knownEntityIds = new Set([
    'SETTINGS-GLOBAL',
    'APP-SETTINGS',
    ...members.map((m) => m.id),
    ...groups.map((g) => g.id),
    ...schedules.map((s) => s.id),
    ...initialObligations.map((o) => o.id),
    ...transactions.map((t) => t.id),
    ...auctions.map((a) => a.id),
    ...friendshipRecipients.map((r) => r.id),
    ...dividends.map((d) => d.id),
    ...payouts.map((p) => p.id),
    ...notificationQueue.map((n) => n.id),
  ]);
  const missingAuditRefs = [];
  for (const log of auditLogs) {
    if (!knownEntityIds.has(log.entityId)) {
      missingAuditRefs.push(log.id);
    }
  }
  checks.push({
    id: 'REC-10',
    name: 'Audit events reference valid ledger & domain entities',
    status: missingAuditRefs.length === 0 ? 'pass' : 'warning',
    discrepancyCount: missingAuditRefs.length,
    entityIds: missingAuditRefs,
    explanation:
      missingAuditRefs.length === 0
        ? `All ${auditLogs.length} audit event(s) resolve to existing entities.`
        : `${missingAuditRefs.length} audit event(s) reference an entity ID not found in active mock state.`,
  });

  const passedCount = checks.filter((c) => c.status === 'pass').length;
  const warningCount = checks.filter((c) => c.status === 'warning').length;
  const failedCount = checks.filter((c) => c.status === 'fail').length;

  return {
    checkedAt: new Date().toISOString(),
    summary: {
      totalChecks: checks.length,
      passedCount,
      warningCount,
      failedCount,
      totalObligationsChecked: allObligations.length,
      totalTransactionsChecked: transactions.length,
      netLedgerReceipts: fromPaise(
        transactions.reduce((sum, t) => {
          if (t.transactionType === 'receipt') return sum + toPaise(t.amount);
          if (t.transactionType === 'reversal') return sum - toPaise(t.amount);
          return sum;
        }, 0)
      ),
    },
    checks,
  };
}
