import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  appendAuditRecord,
  createAuditRecord,
  filterAuditLogs,
} from '../auditEngine.js';
import { runFinancialReconciliation } from '../reconciliationEngine.js';
import {
  buildAuctionDividendReport,
  buildCollectionReport,
  buildGroupFinancialReport,
  buildInitialPaymentReport,
  buildMemberStatement,
  buildNotificationActivityReport,
  buildPayoutReport,
  filterLedgerTransactions,
} from '../reportsEngine.js';
import { generateReceiptNumber } from '../financialLedger.js';
import {
  INITIAL_APP_SETTINGS,
  validateSettings,
} from '../settingsEngine.js';
import {
  buildExcelWorkbook,
  buildPdfDocument,
  formatPdfCurrency,
} from '../../utils/exportEngine.js';

function makePhase6Fixtures() {
  const members = [
    { id: 'MEM-01', fullName: 'Raghavendra Rao', phone: '+91 98450 21490', status: 'active' },
    { id: 'MEM-02', fullName: 'Meenakshi Sundaram', phone: '+91 98401 77312', status: 'active' },
  ];

  const groups = [
    {
      id: 'GRP-101',
      name: 'Lakshmi Gold 5L',
      type: 'Auction',
      chitAmount: 500000,
      memberCount: 20,
      monthlyInstallment: 25000,
      totalCycles: 20,
      dueDay: 5,
      status: 'active',
    },
    {
      id: 'GRP-103',
      name: 'Cauvery Friends 2L',
      type: 'Friendship',
      chitAmount: 200000,
      memberCount: 10,
      monthlyInstallment: 20000,
      totalCycles: 10,
      dueDay: 15,
      status: 'active',
    },
  ];

  const enrollments = [
    { id: 'ENR-1', groupId: 'GRP-101', memberId: 'MEM-01', status: 'active' },
    { id: 'ENR-2', groupId: 'GRP-103', memberId: 'MEM-02', status: 'active' },
  ];

  const schedules = [
    {
      id: 'SCH-01',
      obligationType: 'installment',
      groupId: 'GRP-101',
      groupName: 'Lakshmi Gold 5L',
      memberId: 'MEM-01',
      memberName: 'Raghavendra Rao',
      cycleNumber: 8,
      dueDate: '2026-12-05',
      expectedAmount: 21500,
      allocatedAmount: 21500,
      remainingBalance: 0,
      status: 'paid',
    },
    {
      id: 'SCH-02',
      obligationType: 'installment',
      groupId: 'GRP-103',
      groupName: 'Cauvery Friends 2L',
      memberId: 'MEM-02',
      memberName: 'Meenakshi Sundaram',
      cycleNumber: 4,
      dueDate: '2026-12-15',
      expectedAmount: 20000,
      allocatedAmount: 0,
      remainingBalance: 20000,
      status: 'overdue',
    },
  ];

  const initialObligations = [
    {
      id: 'INIT-01',
      obligationType: 'initial_payment',
      groupId: 'GRP-101',
      groupName: 'Lakshmi Gold 5L',
      memberId: 'MEM-01',
      memberName: 'Raghavendra Rao',
      mode: 'mandatory',
      accountingTreatment: 'refundable',
      dueDate: '2026-05-02',
      expectedAmount: 25000,
      allocatedAmount: 25000,
      remainingBalance: 0,
      status: 'paid',
    },
  ];

  const transactions = [
    {
      id: 'TXN-9045',
      receiptNumber: 'RCPT-2612-045',
      transactionType: 'receipt',
      memberId: 'MEM-01',
      memberName: 'Raghavendra Rao',
      groupId: 'GRP-101',
      groupName: 'Lakshmi Gold 5L',
      cycleNumber: 8,
      amount: 21500,
      paymentDate: '2026-12-06',
      paymentMethod: 'Cash',
      referenceNumber: 'CASH-118',
      status: 'completed',
    },
    {
      id: 'TXN-9043',
      receiptNumber: 'RCPT-2605-012',
      transactionType: 'receipt',
      memberId: 'MEM-01',
      memberName: 'Raghavendra Rao',
      groupId: 'GRP-101',
      groupName: 'Lakshmi Gold 5L',
      cycleNumber: null,
      amount: 25000,
      paymentDate: '2026-05-02',
      paymentMethod: 'Bank transfer',
      referenceNumber: 'NEFT-501204',
      status: 'completed',
    },
    {
      id: 'TXN-9044',
      receiptNumber: 'RCPT-2612-044',
      transactionType: 'receipt',
      memberId: 'MEM-02',
      memberName: 'Meenakshi Sundaram',
      groupId: 'GRP-103',
      groupName: 'Cauvery Friends 2L',
      cycleNumber: 4,
      amount: 10000,
      paymentDate: '2026-12-16',
      paymentMethod: 'UPI',
      referenceNumber: 'UPI-440011',
      status: 'partial',
    },
    {
      id: 'TXN-REV-9044',
      receiptNumber: 'REV-RCPT-2612-044',
      transactionType: 'reversal',
      reversedTransactionId: 'TXN-9044',
      reversedReceiptNumber: 'RCPT-2612-044',
      memberId: 'MEM-02',
      memberName: 'Meenakshi Sundaram',
      groupId: 'GRP-103',
      groupName: 'Cauvery Friends 2L',
      cycleNumber: 4,
      amount: 10000,
      paymentDate: '2026-12-17',
      paymentMethod: 'UPI',
      referenceNumber: 'REV-UPI-440011',
      status: 'reversed',
      reason: 'UPI transfer returned',
    },
  ];

  const allocations = [
    {
      id: 'ALC-1',
      allocationType: 'payment',
      transactionId: 'TXN-9045',
      obligationId: 'SCH-01',
      allocatedAmount: 21500,
      createdAt: '2026-12-06T10:00:00Z',
    },
    {
      id: 'ALC-2',
      allocationType: 'payment',
      transactionId: 'TXN-9043',
      obligationId: 'INIT-01',
      allocatedAmount: 25000,
      createdAt: '2026-05-02T10:00:00Z',
    },
    {
      id: 'ALC-3',
      allocationType: 'payment',
      transactionId: 'TXN-9044',
      obligationId: 'SCH-02',
      allocatedAmount: 10000,
      createdAt: '2026-12-16T10:00:00Z',
    },
    {
      id: 'ALC-4',
      allocationType: 'reversal',
      reversedAllocationId: 'ALC-3',
      transactionId: 'TXN-REV-9044',
      obligationId: 'SCH-02',
      allocatedAmount: -10000,
      createdAt: '2026-12-17T10:00:00Z',
    },
  ];

  const auctions = [
    {
      id: 'AUC-401',
      groupId: 'GRP-101',
      groupName: 'Lakshmi Gold 5L',
      cycleNumber: 8,
      auctionDate: '2026-12-05',
      status: 'completed',
      winnerId: 'MEM-01',
      winnerName: 'Raghavendra Rao',
      winningBidDiscount: 70000,
      commissionAmount: 25000,
      dividendPool: 45000,
      calculationSnapshot: {
        inputs: { winningBidDiscount: 70000, recipientCount: 20, remainderHandling: 'carry_forward_pool' },
        outputs: {
          commissionAmount: 25000,
          netDividendPool: 45000,
          dividendPerMember: 2250,
          totalDistributed: 45000,
          unallocatedRemainder: 0,
          netPayableAmount: 430000,
        },
      },
      correctionHistory: [],
    },
  ];

  const friendshipRecipients = [
    {
      id: 'RCP-701',
      groupId: 'GRP-103',
      groupName: 'Cauvery Friends 2L',
      cycleNumber: 4,
      recipientId: 'MEM-02',
      recipientName: 'Meenakshi Sundaram',
      potAmount: 200000,
    },
  ];

  const dividends = [
    {
      id: 'DIV-601',
      auctionId: 'AUC-401',
      groupId: 'GRP-101',
      groupName: 'Lakshmi Gold 5L',
      cycleNumber: 8,
      dividendPool: 45000,
      eligibleMemberCount: 20,
      dividendPerMember: 2250,
      unallocatedRemainder: 0,
      remainderHandling: 'carry_forward_pool',
      allocationStatus: 'confirmed',
    },
  ];

  const payouts = [
    {
      id: 'PAY-301',
      sourceType: 'auction',
      sourceId: 'AUC-401',
      groupId: 'GRP-101',
      groupName: 'Lakshmi Gold 5L',
      cycleNumber: 8,
      recipientId: 'MEM-01',
      recipientName: 'Raghavendra Rao',
      grossAmount: 500000,
      commissionAndDeductions: 70000,
      netPayableAmount: 430000,
      status: 'disbursed',
      paymentMethod: 'Bank transfer',
      referenceNumber: 'NEFT-9901',
      payoutDate: '2026-12-08',
      attemptHistory: [{ id: 'PA-1', status: 'disbursed' }],
    },
    {
      id: 'PAY-302',
      sourceType: 'friendship',
      sourceId: 'RCP-701',
      groupId: 'GRP-103',
      groupName: 'Cauvery Friends 2L',
      cycleNumber: 4,
      recipientId: 'MEM-02',
      recipientName: 'Meenakshi Sundaram',
      grossAmount: 200000,
      commissionAndDeductions: 0,
      netPayableAmount: 200000,
      status: 'pending',
      attemptHistory: [{ id: 'PA-2', status: 'pending' }],
    },
  ];

  const notificationQueue = [
    {
      id: 'MSG-801',
      recipientName: 'Meenakshi Sundaram',
      category: 'overdue_due',
      channel: 'SMS',
      status: 'failed',
      retryCount: 1,
      failureReason: 'Simulated gateway timeout',
      createdAt: '2026-12-18T10:00:00Z',
    },
  ];

  const auditLogs = [
    createAuditRecord({
      existingLogs: [],
      eventType: 'payment.recorded',
      category: 'payment',
      entityType: 'PaymentTransaction',
      entityId: 'TXN-9045',
      action: 'Payment recorded',
      actor: 'Suresh Narayanan',
      afterState: { amount: 21500, receiptNumber: 'RCPT-2612-045' },
      relatedIds: ['SCH-01'],
    }),
  ];

  return {
    members,
    groups,
    enrollments,
    schedules,
    initialObligations,
    transactions,
    allocations,
    auctions,
    friendshipRecipients,
    dividends,
    payouts,
    notificationQueue,
    auditLogs,
  };
}

describe('Phase 6 Engines — Ledger, Reports, Audit, Settings, Reconciliation & Exports', () => {
  it('Transaction Ledger: filters receipts, reversals, methods, and preserves reversed originals', () => {
    const { transactions } = makePhase6Fixtures();

    const reversedOnly = filterLedgerTransactions(transactions, {
      reversalFilter: 'reversed_only',
    });
    assert.equal(reversedOnly.length, 2); // TXN-9044 (reversed original) + TXN-REV-9044 (reversal)

    const activeOnly = filterLedgerTransactions(transactions, {
      reversalFilter: 'active_only',
    });
    assert.equal(activeOnly.length, 2); // TXN-9045 + TXN-9043

    const searchByRef = filterLedgerTransactions(transactions, { search: 'NEFT-501204' });
    assert.equal(searchByRef.length, 1);
    assert.equal(searchByRef[0].id, 'TXN-9043');
  });

  it('Reports: computes Collection, Member Statement, Group, Auction Snapshot, Payout, Initial & Notification reports', () => {
    const f = makePhase6Fixtures();

    // Collection report
    const col = buildCollectionReport({
      schedules: f.schedules,
      filters: { month: '2026-12' },
    });
    assert.equal(col.summary.expected, 41500);
    assert.equal(col.summary.collected, 21500);
    assert.equal(col.summary.outstanding, 20000);
    assert.equal(col.summary.overdue, 20000);
    assert.equal(col.summary.paidCount, 1);
    assert.equal(col.summary.recoveryPct, 51.8);

    // Member statement with opening balance
    const stmt = buildMemberStatement({
      memberId: 'MEM-01',
      ...f,
      dateFrom: '2026-12-01',
      dateTo: '2026-12-31',
    });
    assert.equal(stmt.openingBalance, 0); // May 25,000 paid in May
    assert.equal(stmt.periodCharges, 21500);
    assert.equal(stmt.periodNetPayments, 21500);
    assert.equal(stmt.closingBalance, 0);

    // Group report distinguishes Auction vs Friendship
    const grpRep = buildGroupFinancialReport(f);
    const aucRow = grpRep.rows.find((r) => r.group.id === 'GRP-101');
    const frRow = grpRep.rows.find((r) => r.group.id === 'GRP-103');
    assert.equal(aucRow.completedAuctionsCount, 1);
    assert.equal(aucRow.designatedRecipientsCount, null);
    assert.equal(frRow.designatedRecipientsCount, 1);
    assert.equal(frRow.completedAuctionsCount, null);

    // Auction snapshot report preserves snapshot values without recalculating from mutated group rules
    const aucRep = buildAuctionDividendReport({
      auctions: f.auctions,
      dividends: f.dividends,
    });
    assert.equal(aucRep.rows[0].commissionAmount, 25000);
    assert.equal(aucRep.rows[0].perMemberAllocation, 2250);

    // Payout report separates status totals
    const payRep = buildPayoutReport({ payouts: f.payouts });
    assert.equal(payRep.summary.disbursedTotal, 430000);
    assert.equal(payRep.summary.pendingTotal, 200000);
    assert.equal(payRep.summary.approvedTotal, 0);
    assert.equal(payRep.summary.failedTotal, 0);

    // Initial payment report
    const initRep = buildInitialPaymentReport({ initialObligations: f.initialObligations });
    assert.equal(initRep.summary.expected, 25000);
    assert.equal(initRep.summary.allocated, 25000);

    // Notification activity report
    const notifRep = buildNotificationActivityReport({
      notificationQueue: f.notificationQueue,
    });
    assert.equal(notifRep.summary.failedCount, 1);
    assert.equal(notifRep.rows[0].simulatedLabel, 'Simulated (Mock Mode)');
  });

  it('Audit Logs: enforces append-only, sanitization, before/after state, and filtering', () => {
    const rec1 = createAuditRecord({
      existingLogs: [],
      eventType: 'settings.updated',
      category: 'settings',
      entityType: 'ApplicationSettings',
      entityId: 'SETTINGS-GLOBAL',
      action: 'Updated receipt prefix',
      actor: 'Suresh Narayanan',
      beforeState: { receiptPrefix: 'RCPT', jwtSecret: 'should-be-stripped' },
      afterState: { receiptPrefix: 'CHIT', apiKey: 'strip-me' },
    });

    assert.equal(rec1.id, 'AUD-1001');
    assert.equal(rec1.beforeState.jwtSecret, undefined);
    assert.equal(rec1.afterState.apiKey, undefined);

    const rec2 = createAuditRecord({
      existingLogs: [rec1],
      eventType: 'payment.recorded',
      category: 'payment',
      entityType: 'PaymentTransaction',
      entityId: 'TXN-9045',
      action: 'Payment recorded',
    });
    const logs = appendAuditRecord([rec1], rec2);
    assert.equal(logs.length, 2);
    assert.throws(() => appendAuditRecord(logs, rec2), /Duplicate audit ID/i);

    const filtered = filterAuditLogs(logs, { category: 'settings' });
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0].id, 'AUD-1001');
  });

  it('Settings: validates inputs and preserves historical dates/receipts', () => {
    const validErrors = validateSettings(INITIAL_APP_SETTINGS);
    assert.equal(Object.keys(validErrors).length, 0);

    const badErrors = validateSettings({
      ...INITIAL_APP_SETTINGS,
      organization: { ...INITIAL_APP_SETTINGS.organization, contactEmail: 'bad-email', contactPhone: '123' },
      receipt: { ...INITIAL_APP_SETTINGS.receipt, receiptPrefix: 'bad-!' },
      preferences: { ...INITIAL_APP_SETTINGS.preferences, tablePageSize: 200 },
    });
    assert.ok(badErrors.contactEmail);
    assert.ok(badErrors.contactPhone);
    assert.ok(badErrors.receiptPrefix);
    assert.ok(badErrors.tablePageSize);

    // Custom receipt prefix applies only to newly generated receipts; historical receipts stay untouched
    const f = makePhase6Fixtures();
    const beforeHistorical = f.transactions.map((t) => t.receiptNumber);
    const nextReceipt = generateReceiptNumber(f.transactions, '2026-12-20', 'SLCF');
    assert.equal(nextReceipt, 'SLCF-2612-049');
    assert.deepEqual(
      f.transactions.map((t) => t.receiptNumber),
      beforeHistorical
    );
  });

  it('Reconciliation: passes valid ledger and detects every simulated discrepancy', () => {
    const f = makePhase6Fixtures();

    // Valid baseline passes all 10 checks
    const clean = runFinancialReconciliation(f);
    assert.equal(clean.summary.failedCount, 0);
    assert.equal(clean.summary.warningCount, 0);
    assert.equal(clean.summary.passedCount, 10);

    // 1. Over-allocation detection
    const overAlloc = runFinancialReconciliation({
      ...f,
      allocations: [
        ...f.allocations,
        { id: 'ALC-BAD', allocationType: 'payment', transactionId: 'TXN-9045', obligationId: 'SCH-01', allocatedAmount: 5000 },
      ],
    });
    assert.equal(overAlloc.checks.find((c) => c.id === 'REC-01').status, 'fail');

    // 2. Invalid reversal detection
    const badReversal = runFinancialReconciliation({
      ...f,
      transactions: [
        ...f.transactions,
        { id: 'TXN-REV-ORPHAN', transactionType: 'reversal', reversedTransactionId: 'TXN-MISSING', amount: 500 },
      ],
    });
    assert.equal(badReversal.checks.find((c) => c.id === 'REC-02').status, 'fail');

    // 3. Duplicate schedule detection
    const dupSched = runFinancialReconciliation({
      ...f,
      schedules: [...f.schedules, { ...f.schedules[0], id: 'SCH-DUP' }],
    });
    assert.equal(dupSched.checks.find((c) => c.id === 'REC-05').status, 'fail');

    // 4. Dividend mismatch detection
    const divMismatch = runFinancialReconciliation({
      ...f,
      dividends: [{ ...f.dividends[0], dividendPool: 99999 }],
    });
    assert.equal(divMismatch.checks.find((c) => c.id === 'REC-06').status, 'fail');

    // 5. Payout mismatch detection
    const payMismatch = runFinancialReconciliation({
      ...f,
      payouts: [{ ...f.payouts[0], netPayableAmount: 12345 }, f.payouts[1]],
    });
    assert.equal(payMismatch.checks.find((c) => c.id === 'REC-07').status, 'fail');

    // 6. Missing audit reference detection
    const missingAudit = runFinancialReconciliation({
      ...f,
      auditLogs: [{ id: 'AUD-ORPHAN', entityId: 'NON-EXISTENT-999' }],
    });
    assert.equal(missingAudit.checks.find((c) => c.id === 'REC-10').status, 'warning');
  });

  it('Exports: generates valid PDF bytes and parses generated Excel (.xlsx) matching filtered rows and totals', async () => {
    const f = makePhase6Fixtures();
    const col = buildCollectionReport({
      schedules: f.schedules,
      filters: { month: '2026-12' },
    });

    const columns = [
      { key: 'id', header: 'Installment ID' },
      { key: 'memberName', header: 'Member' },
      { key: 'expectedDisplay', excelKey: 'expectedAmount', header: 'Expected' },
      { key: 'collectedDisplay', excelKey: 'allocatedAmount', header: 'Collected' },
    ];
    const rows = col.rows.map((r) => ({
      ...r,
      expectedDisplay: formatPdfCurrency(r.expectedAmount),
      collectedDisplay: formatPdfCurrency(r.allocatedAmount),
    }));
    const totalsRow = {
      id: 'TOTAL',
      memberName: `${col.rows.length} rows`,
      expectedDisplay: formatPdfCurrency(col.summary.expected),
      expectedAmount: col.summary.expected,
      collectedDisplay: formatPdfCurrency(col.summary.collected),
      allocatedAmount: col.summary.collected,
    };

    // PDF verification
    const doc = await buildPdfDocument({
      organizationName: 'Sri Lakshmi Chit Funds',
      title: 'Collection Report',
      metadataPairs: [['Period', 'Dec 2026']],
      columns,
      rows,
      totalsRow,
    });
    const pdfBytes = new Uint8Array(doc.output('arraybuffer'));
    const headerAscii = new TextDecoder().decode(pdfBytes.slice(0, 8));
    assert.ok(headerAscii.startsWith('%PDF-'));
    assert.ok(pdfBytes.length > 1000);

    // Excel verification (build -> write buffer -> read back & assert contents)
    const { workbook, XLSX } = await buildExcelWorkbook({
      organizationName: 'Sri Lakshmi Chit Funds',
      sheetName: 'Collections',
      title: 'Collection Report',
      metadataPairs: [['Period', 'Dec 2026']],
      columns,
      rows,
      totalsRow,
    });
    const xlsxBuffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    const parsedWb = XLSX.read(xlsxBuffer, { type: 'buffer' });
    assert.deepEqual(parsedWb.SheetNames, ['Collections']);
    const aoa = XLSX.utils.sheet_to_json(parsedWb.Sheets.Collections, { header: 1 });

    // Find header row & verify filtered rows + totals
    const headerIdx = aoa.findIndex((row) => row[0] === 'Installment ID');
    assert.ok(headerIdx >= 0);
    assert.equal(aoa[headerIdx + 1][0], 'SCH-01');
    assert.equal(aoa[headerIdx + 2][0], 'SCH-02');
    assert.equal(aoa[headerIdx + 3][0], 'TOTAL');
    assert.equal(aoa[headerIdx + 3][2], 41500);
    assert.equal(aoa[headerIdx + 3][3], 21500);
  });
});
