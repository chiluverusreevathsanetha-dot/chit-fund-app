import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyFutureScheduleUpdate,
  calculateObligationStatus,
  calculateRemainingBalance,
  computeCycleDueDate,
  createCompensatingReversal,
  getReversalForTransaction,
  getValidAllocatedAmount,
  hydrateObligation,
  previewFutureScheduleUpdate,
  previewInitialPaymentObligations,
  previewInstallmentSchedules,
  processPaymentTransaction,
  toPaise,
} from '../financialLedger.js';

const REF_DATE = '2026-12-20';

function makeFixtures() {
  const members = [
    { id: 'MEM-01', fullName: 'Raghavendra Rao', phone: '+91 98450 21490', status: 'active' },
    { id: 'MEM-02', fullName: 'Meenakshi Sundaram', phone: '+91 98401 77312', status: 'active' },
    { id: 'MEM-12', fullName: 'Kavitha Balasubramanian', phone: '+91 97890 44123', status: 'inactive' },
  ];

  const group = {
    id: 'GRP-201',
    name: 'Test Gold 2L',
    type: 'Auction',
    chitAmount: 200000,
    memberCount: 10,
    monthlyInstallment: 20000,
    startMonth: '2026-12',
    endMonth: '2027-09',
    currentCycle: 1,
    totalCycles: 10,
    dueDay: 15,
    timezone: 'Asia/Kolkata',
    status: 'active',
    initialPaymentConfig: {
      mode: 'none',
      amount: 0,
      dueDateRule: 'on_enrollment',
      accountingTreatment: 'refundable',
    },
    rules: {},
  };

  const enrollments = [
    { id: 'ENR-1', groupId: 'GRP-201', memberId: 'MEM-01', joinedAt: '2026-12-01', status: 'active' },
    { id: 'ENR-2', groupId: 'GRP-201', memberId: 'MEM-02', joinedAt: '2026-12-01', status: 'active' },
    { id: 'ENR-3', groupId: 'GRP-201', memberId: 'MEM-12', joinedAt: '2026-12-01', status: 'active' },
  ];

  const obligations = [
    {
      id: 'SCH-01',
      obligationType: 'installment',
      groupId: 'GRP-201',
      groupName: 'Test Gold 2L',
      memberId: 'MEM-01',
      memberName: 'Raghavendra Rao',
      cycleNumber: 1,
      dueDate: '2026-12-15',
      expectedAmount: 20000,
    },
    {
      id: 'SCH-02',
      obligationType: 'installment',
      groupId: 'GRP-201',
      groupName: 'Test Gold 2L',
      memberId: 'MEM-01',
      memberName: 'Raghavendra Rao',
      cycleNumber: 2,
      dueDate: '2027-01-15',
      expectedAmount: 20000,
    },
  ];

  return { members, group, enrollments, obligations };
}

describe('ChitManager Financial Ledger & Invariants', () => {
  it('1. Full payment settles obligation to paid with 0 remaining balance', () => {
    const { obligations } = makeFixtures();
    const res = processPaymentTransaction({
      memberId: 'MEM-01',
      memberName: 'Raghavendra Rao',
      paymentAmount: 20000,
      paymentDate: '2026-12-20',
      paymentMethod: 'UPI',
      referenceNumber: 'UPI-FULL-001',
      idempotencyKey: 'IDEM-FULL-1',
      allocationsInput: [{ obligationId: 'SCH-01', amount: 20000 }],
      obligations,
      referenceDate: REF_DATE,
    });

    assert.equal(res.transaction.status, 'completed');
    const hydrated = hydrateObligation(obligations[0], res.allocations, REF_DATE);
    assert.equal(hydrated.allocatedAmount, 20000);
    assert.equal(hydrated.remainingBalance, 0);
    assert.equal(hydrated.status, 'paid');
  });

  it('2. Partial payment updates allocatedAmount, remainingBalance, and status to partial', () => {
    const { obligations } = makeFixtures();
    const res = processPaymentTransaction({
      memberId: 'MEM-01',
      memberName: 'Raghavendra Rao',
      paymentAmount: 7500,
      paymentDate: '2026-12-20',
      paymentMethod: 'Cash',
      referenceNumber: '',
      idempotencyKey: 'IDEM-PART-1',
      allocationsInput: [{ obligationId: 'SCH-01', amount: 7500 }],
      obligations,
      referenceDate: REF_DATE,
    });

    assert.equal(res.transaction.status, 'partial');
    const hydrated = hydrateObligation(obligations[0], res.allocations, REF_DATE);
    assert.equal(hydrated.allocatedAmount, 7500);
    assert.equal(hydrated.remainingBalance, 12500);
    assert.equal(hydrated.status, 'partial');
  });

  it('3. Multiple partial payments accumulate cleanly until obligation reaches paid', () => {
    const { obligations } = makeFixtures();
    const p1 = processPaymentTransaction({
      memberId: 'MEM-01',
      memberName: 'Raghavendra Rao',
      paymentAmount: 8000,
      paymentDate: '2026-12-16',
      paymentMethod: 'UPI',
      referenceNumber: 'UPI-P1',
      idempotencyKey: 'IDEM-MP-1',
      allocationsInput: [{ obligationId: 'SCH-01', amount: 8000 }],
      obligations,
      referenceDate: REF_DATE,
    });

    const p2 = processPaymentTransaction({
      memberId: 'MEM-01',
      memberName: 'Raghavendra Rao',
      paymentAmount: 12000,
      paymentDate: '2026-12-20',
      paymentMethod: 'Bank transfer',
      referenceNumber: 'NEFT-P2',
      idempotencyKey: 'IDEM-MP-2',
      existingTransactions: [p1.transaction],
      existingAllocations: p1.allocations,
      allocationsInput: [{ obligationId: 'SCH-01', amount: 12000 }],
      obligations,
      referenceDate: REF_DATE,
    });

    const allAllocations = [...p1.allocations, ...p2.allocations];
    const hydrated = hydrateObligation(obligations[0], allAllocations, REF_DATE);
    assert.equal(hydrated.allocatedAmount, 20000);
    assert.equal(hydrated.remainingBalance, 0);
    assert.equal(hydrated.status, 'paid');
  });

  it('4 & 18. Allocates one payment across multiple obligations and maintains sum(allocations) <= tx.amount', () => {
    const { obligations } = makeFixtures();
    const res = processPaymentTransaction({
      memberId: 'MEM-01',
      memberName: 'Raghavendra Rao',
      paymentAmount: 30000,
      paymentDate: '2026-12-20',
      paymentMethod: 'Bank transfer',
      referenceNumber: 'NEFT-MULTI-01',
      idempotencyKey: 'IDEM-MULTI-1',
      allocationsInput: [
        { obligationId: 'SCH-01', amount: 20000 },
        { obligationId: 'SCH-02', amount: 10000 },
      ],
      obligations,
      referenceDate: REF_DATE,
    });

    const allocSumPaise = res.allocations.reduce((s, a) => s + toPaise(a.allocatedAmount), 0);
    assert.ok(allocSumPaise <= toPaise(res.transaction.amount));
    assert.equal(allocSumPaise, toPaise(30000));

    const sch1 = hydrateObligation(obligations[0], res.allocations, REF_DATE);
    const sch2 = hydrateObligation(obligations[1], res.allocations, REF_DATE);
    assert.equal(sch1.status, 'paid');
    assert.equal(sch2.status, 'partial');
    assert.equal(sch2.remainingBalance, 10000);
  });

  it('5. Rejects attempted overpayment exceeding remaining obligation balance', () => {
    const { obligations } = makeFixtures();
    assert.throws(
      () =>
        processPaymentTransaction({
          memberId: 'MEM-01',
          memberName: 'Raghavendra Rao',
          paymentAmount: 25000,
          paymentDate: '2026-12-20',
          paymentMethod: 'UPI',
          referenceNumber: 'UPI-OVER-1',
          idempotencyKey: 'IDEM-OVER-1',
          allocationsInput: [{ obligationId: 'SCH-01', amount: 25000 }],
          obligations,
          referenceDate: REF_DATE,
        }),
      /exceeds remaining balance/i
    );
  });

  it('6. Rejects zero and negative payment amounts', () => {
    const { obligations } = makeFixtures();
    for (const badAmount of [0, -500]) {
      assert.throws(
        () =>
          processPaymentTransaction({
            memberId: 'MEM-01',
            memberName: 'Raghavendra Rao',
            paymentAmount: badAmount,
            paymentDate: '2026-12-20',
            paymentMethod: 'Cash',
            referenceNumber: '',
            idempotencyKey: `IDEM-BAD-${badAmount}`,
            allocationsInput: [{ obligationId: 'SCH-01', amount: badAmount }],
            obligations,
            referenceDate: REF_DATE,
          }),
        /greater than zero/i
      );
    }
  });

  it('7. Blocks duplicate submission using the same idempotency key', () => {
    const { obligations } = makeFixtures();
    const processed = new Set(['IDEM-DUP-KEY']);
    assert.throws(
      () =>
        processPaymentTransaction({
          memberId: 'MEM-01',
          memberName: 'Raghavendra Rao',
          paymentAmount: 5000,
          paymentDate: '2026-12-20',
          paymentMethod: 'Cash',
          referenceNumber: '',
          idempotencyKey: 'IDEM-DUP-KEY',
          processedIdempotencyKeys: processed,
          allocationsInput: [{ obligationId: 'SCH-01', amount: 5000 }],
          obligations,
          referenceDate: REF_DATE,
        }),
      /Duplicate submission blocked/i
    );
  });

  it('8. Detects duplicate transaction reference for non-cash payments', () => {
    const { obligations } = makeFixtures();
    const p1 = processPaymentTransaction({
      memberId: 'MEM-01',
      memberName: 'Raghavendra Rao',
      paymentAmount: 5000,
      paymentDate: '2026-12-20',
      paymentMethod: 'UPI',
      referenceNumber: 'UTR-99887766',
      idempotencyKey: 'IDEM-REF-1',
      allocationsInput: [{ obligationId: 'SCH-01', amount: 5000 }],
      obligations,
      referenceDate: REF_DATE,
    });

    assert.throws(
      () =>
        processPaymentTransaction({
          memberId: 'MEM-01',
          memberName: 'Raghavendra Rao',
          paymentAmount: 5000,
          paymentDate: '2026-12-20',
          paymentMethod: 'UPI',
          referenceNumber: 'utr-99887766',
          idempotencyKey: 'IDEM-REF-2',
          existingTransactions: [p1.transaction],
          existingAllocations: p1.allocations,
          allocationsInput: [{ obligationId: 'SCH-01', amount: 5000 }],
          obligations,
          referenceDate: REF_DATE,
        }),
      /Duplicate transaction reference/i
    );
  });

  it('9 & 11. Reversal of a full payment preserves original records and restores overdue balance', () => {
    const { obligations } = makeFixtures();
    const p1 = processPaymentTransaction({
      memberId: 'MEM-01',
      memberName: 'Raghavendra Rao',
      paymentAmount: 20000,
      paymentDate: '2026-12-20',
      paymentMethod: 'UPI',
      referenceNumber: 'UPI-REV-FULL',
      idempotencyKey: 'IDEM-RF-1',
      allocationsInput: [{ obligationId: 'SCH-01', amount: 20000 }],
      obligations,
      referenceDate: REF_DATE,
    });

    const rev = createCompensatingReversal({
      originalTransactionId: p1.transaction.id,
      reason: 'UPI transfer bounced / returned by bank',
      recordedBy: 'Suresh Narayanan',
      existingTransactions: [p1.transaction],
      existingAllocations: p1.allocations,
    });

    const allTx = [p1.transaction, rev.reversalTransaction];
    const allAlc = [...p1.allocations, ...rev.reversalAllocations];

    // Original transaction & allocation preserved untouched
    assert.equal(p1.transaction.status, 'completed');
    assert.equal(p1.allocations[0].allocatedAmount, 20000);
    assert.ok(getReversalForTransaction(p1.transaction.id, allTx));

    const recalculated = hydrateObligation(obligations[0], allAlc, REF_DATE);
    assert.equal(recalculated.allocatedAmount, 0);
    assert.equal(recalculated.remainingBalance, 20000);
    assert.equal(recalculated.status, 'overdue');
  });

  it('10 & 11. Reversal of one partial payment out of two recalculates remaining partial balance', () => {
    const { obligations } = makeFixtures();
    const p1 = processPaymentTransaction({
      memberId: 'MEM-01',
      memberName: 'Raghavendra Rao',
      paymentAmount: 8000,
      paymentDate: '2026-12-16',
      paymentMethod: 'UPI',
      referenceNumber: 'UPI-RP-1',
      idempotencyKey: 'IDEM-RP-1',
      allocationsInput: [{ obligationId: 'SCH-01', amount: 8000 }],
      obligations,
      referenceDate: REF_DATE,
    });

    const p2 = processPaymentTransaction({
      memberId: 'MEM-01',
      memberName: 'Raghavendra Rao',
      paymentAmount: 12000,
      paymentDate: '2026-12-20',
      paymentMethod: 'UPI',
      referenceNumber: 'UPI-RP-2',
      idempotencyKey: 'IDEM-RP-2',
      existingTransactions: [p1.transaction],
      existingAllocations: p1.allocations,
      allocationsInput: [{ obligationId: 'SCH-01', amount: 12000 }],
      obligations,
      referenceDate: REF_DATE,
    });

    const rev = createCompensatingReversal({
      originalTransactionId: p2.transaction.id,
      reason: 'Entered wrong amount on second transfer',
      recordedBy: 'Suresh Narayanan',
      existingTransactions: [p1.transaction, p2.transaction],
      existingAllocations: [...p1.allocations, ...p2.allocations],
    });

    const allAlc = [...p1.allocations, ...p2.allocations, ...rev.reversalAllocations];
    const recalculated = hydrateObligation(obligations[0], allAlc, REF_DATE);
    assert.equal(recalculated.allocatedAmount, 8000);
    assert.equal(recalculated.remainingBalance, 12000);
    assert.equal(recalculated.status, 'partial');
  });

  it('12. Initial payment generates obligations preserving each accounting treatment', () => {
    const { members, group, enrollments } = makeFixtures();
    for (const treatment of [
      'refundable',
      'adjustable',
      'separate_charge',
      'included_in_first_installment',
    ]) {
      const configuredGroup = {
        ...group,
        initialPaymentConfig: {
          mode: 'mandatory',
          amount: 5000,
          dueDateRule: 'before_cycle_1',
          accountingTreatment: treatment,
        },
      };
      const preview = previewInitialPaymentObligations({
        group: configuredGroup,
        enrollments,
        members,
        referenceDate: REF_DATE,
      });

      assert.equal(preview.toCreate.length, 2); // excludes inactive MEM-12
      assert.equal(preview.skippedInactive, 1);
      assert.equal(preview.toCreate[0].obligationType, 'initial_payment');
      assert.equal(preview.toCreate[0].accountingTreatment, treatment);
      assert.equal(preview.toCreate[0].expectedAmount, 5000);
      assert.equal(preview.toCreate[0].dueDate, '2026-12-12'); // 3 days before Dec 15
    }
  });

  it('13. Prevents Cycle 1 double-counting when initial payment is included_in_first_installment', () => {
    const { members, group, enrollments } = makeFixtures();
    // Case A: Partial upfront included in Cycle 1 (₹5,000 initial + ₹15,000 Cycle 1 remainder = ₹20,000)
    const partialIncludedGroup = {
      ...group,
      initialPaymentConfig: {
        mode: 'mandatory',
        amount: 5000,
        dueDateRule: 'on_enrollment',
        accountingTreatment: 'included_in_first_installment',
      },
    };
    const initA = previewInitialPaymentObligations({
      group: partialIncludedGroup,
      enrollments,
      members,
      referenceDate: REF_DATE,
    });
    const schA = previewInstallmentSchedules({
      group: partialIncludedGroup,
      enrollments,
      members,
      targetCycles: [1],
      referenceDate: REF_DATE,
    });
    assert.equal(initA.toCreate[0].expectedAmount, 5000);
    assert.equal(schA.toCreate[0].expectedAmount, 15000);
    assert.equal(initA.toCreate[0].expectedAmount + schA.toCreate[0].expectedAmount, 20000);

    // Case B: Full installment included in Cycle 1 (₹20,000 initial -> Cycle 1 schedule omitted)
    const fullIncludedGroup = {
      ...group,
      initialPaymentConfig: {
        mode: 'mandatory',
        amount: 20000,
        dueDateRule: 'with_cycle_1',
        accountingTreatment: 'included_in_first_installment',
      },
    };
    const schB = previewInstallmentSchedules({
      group: fullIncludedGroup,
      enrollments,
      members,
      targetCycles: [1, 2],
      referenceDate: REF_DATE,
    });
    assert.equal(schB.adjustedForInitialPayment, 2);
    // Only Cycle 2 schedules created because Cycle 1 is 100% covered by Initial Payment
    assert.equal(schB.toCreate.length, 2);
    assert.equal(schB.toCreate[0].cycleNumber, 2);
  });

  it('14. Prevents duplicate schedule generation for same (group, member, cycle)', () => {
    const { members, group, enrollments } = makeFixtures();
    const firstRun = previewInstallmentSchedules({
      group,
      enrollments,
      members,
      targetCycles: [1, 2],
      referenceDate: REF_DATE,
    });
    assert.equal(firstRun.toCreate.length, 4);

    const secondRun = previewInstallmentSchedules({
      group,
      enrollments,
      members,
      existingSchedules: firstRun.toCreate,
      targetCycles: [1, 2, 3],
      referenceDate: REF_DATE,
    });
    assert.equal(secondRun.skippedDuplicates, 4);
    assert.equal(secondRun.toCreate.length, 2); // Only Cycle 3 for 2 active members
    assert.equal(secondRun.toCreate[0].cycleNumber, 3);
  });

  it('15. Clamps month-end dueDay across February (non-leap & leap) and 30-day months', () => {
    assert.equal(computeCycleDueDate('2026-01', 1, 31), '2026-01-31');
    assert.equal(computeCycleDueDate('2026-01', 2, 31), '2026-02-28'); // Feb 2026
    assert.equal(computeCycleDueDate('2026-01', 4, 31), '2026-04-30'); // Apr 2026
    assert.equal(computeCycleDueDate('2028-01', 2, 31), '2028-02-29'); // Leap Feb 2028
  });

  it('16. Group configuration changes apply to future unpaid schedules without rewriting historical records', () => {
    const { group } = makeFixtures();
    const existingSchedules = [
      {
        id: 'SCH-PAST-PAID',
        groupId: 'GRP-201',
        memberId: 'MEM-01',
        memberName: 'Raghavendra Rao',
        cycleNumber: 1,
        dueDate: '2026-12-15',
        expectedAmount: 20000,
      },
      {
        id: 'SCH-FUTURE-PARTIAL',
        groupId: 'GRP-201',
        memberId: 'MEM-01',
        memberName: 'Raghavendra Rao',
        cycleNumber: 2,
        dueDate: '2027-01-15',
        expectedAmount: 20000,
      },
      {
        id: 'SCH-FUTURE-UNPAID',
        groupId: 'GRP-201',
        memberId: 'MEM-02',
        memberName: 'Meenakshi Sundaram',
        cycleNumber: 2,
        dueDate: '2027-01-15',
        expectedAmount: 20000,
      },
    ];
    const allocations = [
      { id: 'ALC-1', obligationId: 'SCH-FUTURE-PARTIAL', allocatedAmount: 5000 },
    ];

    const preview = previewFutureScheduleUpdate({
      group: { ...group, currentCycle: 2 },
      existingSchedules,
      allocations,
      nextMonthlyInstallment: 22000,
      nextDueDay: 20,
      referenceDate: REF_DATE,
    });

    assert.equal(preview.preservedHistorical.length, 2);
    assert.equal(preview.affectedFuture.length, 1);
    assert.equal(preview.affectedFuture[0].scheduleId, 'SCH-FUTURE-UNPAID');

    const result = applyFutureScheduleUpdate({
      group: { ...group, currentCycle: 2 },
      existingSchedules,
      allocations,
      nextMonthlyInstallment: 22000,
      nextDueDay: 20,
      referenceDate: REF_DATE,
    });

    const past = result.nextSchedules.find((s) => s.id === 'SCH-PAST-PAID');
    const partial = result.nextSchedules.find((s) => s.id === 'SCH-FUTURE-PARTIAL');
    const future = result.nextSchedules.find((s) => s.id === 'SCH-FUTURE-UNPAID');

    assert.equal(past.expectedAmount, 20000);
    assert.equal(past.dueDate, '2026-12-15');
    assert.equal(partial.expectedAmount, 20000);
    assert.equal(future.expectedAmount, 22000);
    assert.equal(future.dueDate, '2027-01-20');
  });

  it('17. Inactive members are excluded from schedule generation unless explicitly allowed', () => {
    const { members, group, enrollments } = makeFixtures();

    const defaultRun = previewInstallmentSchedules({
      group,
      enrollments,
      members,
      targetCycles: [1],
      referenceDate: REF_DATE,
    });
    assert.equal(defaultRun.toCreate.length, 2);
    assert.equal(defaultRun.skippedInactive, 1);
    assert.ok(!defaultRun.toCreate.some((s) => s.memberId === 'MEM-12'));

    const explicitRuleRun = previewInstallmentSchedules({
      group: { ...group, rules: { allowInactiveScheduleGeneration: true } },
      enrollments,
      members,
      targetCycles: [1],
      referenceDate: REF_DATE,
    });
    assert.equal(explicitRuleRun.toCreate.length, 3);
    assert.ok(explicitRuleRun.toCreate.some((s) => s.memberId === 'MEM-12'));
  });

  it('Distinguishes upcoming, pending, partial, paid, and overdue statuses cleanly', () => {
    assert.equal(
      calculateObligationStatus({
        expectedAmount: 10000,
        allocatedAmount: 0,
        dueDate: '2026-12-15',
        referenceDate: '2026-12-20',
      }),
      'overdue'
    );
    assert.equal(
      calculateObligationStatus({
        expectedAmount: 10000,
        allocatedAmount: 0,
        dueDate: '2026-12-24',
        referenceDate: '2026-12-20',
      }),
      'pending'
    );
    assert.equal(
      calculateObligationStatus({
        expectedAmount: 10000,
        allocatedAmount: 0,
        dueDate: '2027-01-10',
        referenceDate: '2026-12-20',
      }),
      'upcoming'
    );
    assert.equal(
      calculateObligationStatus({
        expectedAmount: 10000,
        allocatedAmount: 4000,
        dueDate: '2026-12-15',
        referenceDate: '2026-12-20',
      }),
      'partial'
    );
    assert.equal(
      calculateObligationStatus({
        expectedAmount: 10000,
        allocatedAmount: 10000,
        dueDate: '2026-12-15',
        referenceDate: '2026-12-20',
      }),
      'paid'
    );

    assert.equal(calculateRemainingBalance(17800, 10000), 7800);
    assert.equal(getValidAllocatedAmount('MISSING', []), 0);
  });
});
