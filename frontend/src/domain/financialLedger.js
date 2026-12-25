/**
 * Pure financial ledger domain engine for ChitManager (Phase 4).
 *
 * Enforces the three-entity ledger invariant from ARCHITECTURE.md:
 *   1. InstallmentSchedule / InitialPaymentObligation (obligation owed)
 *   2. PaymentTransaction (immutable receipt or compensating reversal)
 *   3. PaymentAllocation (links receipt/reversal to obligations)
 *
 * All monetary arithmetic uses integer paise internally to avoid floating-point drift.
 */

export const DEFAULT_TIMEZONE = 'Asia/Kolkata';
export const PENDING_WINDOW_DAYS = 7;

export const PAYMENT_METHODS = ['Cash', 'UPI', 'Bank transfer', 'Cheque', 'Other'];

export function toPaise(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function fromPaise(paise) {
  return Math.round(Number(paise) || 0) / 100;
}

/**
 * Format a Date (or current instant) as YYYY-MM-DD in the given IANA timezone.
 */
export function getDateStringInTimezone(date = new Date(), timeZone = DEFAULT_TIMEZONE) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || DEFAULT_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: DEFAULT_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  }
}

/**
 * Check whether an ISO YYYY-MM-DD string represents a real calendar date.
 */
export function isValidIsoDate(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1) return false;
  const maxDays = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return d <= maxDays;
}

/**
 * Add calendar days to a YYYY-MM-DD string safely in UTC.
 */
export function addDaysToIsoDate(isoDate, deltaDays) {
  if (!isValidIsoDate(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Compute YYYY-MM-DD due date for a 1-indexed cycleNumber, clamping dueDay to month end
 * (handles February 28/29 and 30-day months cleanly without month overflow).
 */
export function computeCycleDueDate(startMonth, cycleNumber, dueDay) {
  if (!/^\d{4}-\d{2}$/.test(startMonth || '') || cycleNumber < 1) {
    return '';
  }
  const [sy, sm] = startMonth.split('-').map(Number);
  const totalMonths = sy * 12 + (sm - 1) + (cycleNumber - 1);
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const clampedDay = Math.max(1, Math.min(Number(dueDay) || 1, daysInTargetMonth));

  return `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(clampedDay).padStart(
    2,
    '0'
  )}`;
}

/**
 * Determine whether a receipt transaction has a compensating reversal transaction.
 */
export function getReversalForTransaction(transactionId, transactions = []) {
  return (
    transactions.find(
      (t) => t.transactionType === 'reversal' && t.reversedTransactionId === transactionId
    ) || null
  );
}

/**
 * Compute net valid allocated amount (in rupees) for a specific obligation ID
 * from append-only PaymentAllocation records (positive receipts + negative reversals).
 */
export function getValidAllocatedAmount(obligationId, allocations = []) {
  const netPaise = allocations
    .filter((a) => (a.obligationId || a.scheduleId) === obligationId)
    .reduce((sum, a) => sum + toPaise(a.allocatedAmount), 0);
  return Math.max(0, fromPaise(netPaise));
}

/**
 * Compute remaining balance = max(0, expectedAmount - validAllocatedAmount).
 */
export function calculateRemainingBalance(expectedAmount, validAllocatedAmount) {
  const remainingPaise = Math.max(0, toPaise(expectedAmount) - toPaise(validAllocatedAmount));
  return fromPaise(remainingPaise);
}

/**
 * Derive obligation status purely from allocations, dueDate, and referenceDate.
 * Distinguishes: upcoming, pending, partial, paid, overdue.
 */
export function calculateObligationStatus({
  expectedAmount,
  allocatedAmount,
  dueDate,
  referenceDate,
  pendingWindowDays = PENDING_WINDOW_DAYS,
}) {
  const expectedPaise = toPaise(expectedAmount);
  const allocatedPaise = toPaise(allocatedAmount);
  const remainingPaise = Math.max(0, expectedPaise - allocatedPaise);

  if (expectedPaise > 0 && remainingPaise === 0) {
    return 'paid';
  }
  if (allocatedPaise > 0 && remainingPaise > 0) {
    return 'partial';
  }
  if (!dueDate || !referenceDate) {
    return 'pending';
  }
  if (dueDate < referenceDate) {
    return 'overdue';
  }
  const pendingCutoff = addDaysToIsoDate(referenceDate, pendingWindowDays);
  if (dueDate <= pendingCutoff) {
    return 'pending';
  }
  return 'upcoming';
}

/**
 * Recompute derived allocatedAmount, remainingBalance, and status for any obligation
 * (monthly InstallmentSchedule or InitialPaymentObligation) from the allocation ledger.
 */
export function hydrateObligation(obligation, allocations = [], referenceDate) {
  const allocatedAmount = getValidAllocatedAmount(obligation.id, allocations);
  const remainingBalance = calculateRemainingBalance(obligation.expectedAmount, allocatedAmount);
  const status = calculateObligationStatus({
    expectedAmount: obligation.expectedAmount,
    allocatedAmount,
    dueDate: obligation.dueDate,
    referenceDate,
  });

  return {
    ...obligation,
    allocatedAmount,
    remainingBalance,
    status,
  };
}

/**
 * Preview monthly installment schedules for a chit group across targetCycles.
 * - Prevents duplicate (groupId, memberId, cycleNumber) obligations.
 * - Excludes inactive members unless group/override explicitly permits.
 * - Prevents Cycle 1 double-counting when initial payment is included_in_first_installment.
 */
export function previewInstallmentSchedules({
  group,
  enrollments = [],
  members = [],
  existingSchedules = [],
  targetCycles = [],
  referenceDate,
  allowInactiveOverride = false,
  nowIso = new Date().toISOString(),
}) {
  if (!group) {
    return {
      toCreate: [],
      skippedDuplicates: 0,
      skippedInactive: 0,
      adjustedForInitialPayment: 0,
    };
  }

  const cyclesToBuild =
    targetCycles.length > 0
      ? targetCycles
      : Array.from({ length: group.totalCycles || group.memberCount || 1 }, (_, i) => i + 1);

  const allowInactive =
    Boolean(allowInactiveOverride) || Boolean(group.rules?.allowInactiveScheduleGeneration);

  const groupEnrollments = enrollments.filter(
    (e) => e.groupId === group.id && e.status === 'active'
  );

  const existingKeys = new Set(
    existingSchedules
      .filter((s) => s.groupId === group.id)
      .map((s) => `${s.groupId}::${s.memberId}::${s.cycleNumber}`)
  );

  const initCfg = group.initialPaymentConfig || { mode: 'none' };
  const initialIncludedInCycle1 =
    initCfg.mode !== 'none' && initCfg.accountingTreatment === 'included_in_first_installment';
  const initialOffsetPaise = initialIncludedInCycle1 ? toPaise(initCfg.amount || 0) : 0;

  const toCreate = [];
  let skippedDuplicates = 0;
  let skippedInactive = 0;
  let adjustedForInitialPayment = 0;

  for (const enr of groupEnrollments) {
    const member = members.find((m) => m.id === enr.memberId);
    if (!member) continue;

    if (member.status !== 'active' && !allowInactive) {
      skippedInactive += cyclesToBuild.length;
      continue;
    }

    for (const cycleNumber of cyclesToBuild) {
      const key = `${group.id}::${member.id}::${cycleNumber}`;
      if (existingKeys.has(key)) {
        skippedDuplicates += 1;
        continue;
      }

      const basePaise = toPaise(group.monthlyInstallment);
      let expectedPaise = basePaise;
      let cycleAdjustmentNote = '';

      if (cycleNumber === 1 && initialIncludedInCycle1 && initialOffsetPaise > 0) {
        expectedPaise = Math.max(0, basePaise - initialOffsetPaise);
        adjustedForInitialPayment += 1;
        if (expectedPaise === 0) {
          // Fully covered by the Initial Payment obligation -> skip creating duplicate ₹0 schedule
          continue;
        }
        cycleAdjustmentNote = `Reduced by ₹${fromPaise(
          initialOffsetPaise
        )} covered in Initial Payment (anti-double-count).`;
      }

      const dueDate = computeCycleDueDate(group.startMonth, cycleNumber, group.dueDay);
      const expectedAmount = fromPaise(expectedPaise);
      const status = calculateObligationStatus({
        expectedAmount,
        allocatedAmount: 0,
        dueDate,
        referenceDate:
          referenceDate || getDateStringInTimezone(new Date(), group.timezone || DEFAULT_TIMEZONE),
      });

      const cycleCode = String(cycleNumber).padStart(2, '0');
      const memberCode = member.id.replace('MEM-', 'M');
      const groupCode = group.id.replace('GRP-', 'G');

      toCreate.push({
        id: `SCH-${groupCode}-C${cycleCode}-${memberCode}`,
        obligationType: 'installment',
        groupId: group.id,
        groupName: group.name,
        memberId: member.id,
        memberName: member.fullName,
        memberPhone: member.phone,
        cycleNumber,
        dueDate,
        expectedAmount,
        allocatedAmount: 0,
        remainingBalance: expectedAmount,
        status,
        timezone: group.timezone || DEFAULT_TIMEZONE,
        adjustmentNote: cycleAdjustmentNote,
        createdAt: nowIso,
      });

      existingKeys.add(key);
    }
  }

  return {
    toCreate,
    skippedDuplicates,
    skippedInactive,
    adjustedForInitialPayment,
  };
}

/**
 * Preview and apply approved group configuration changes to FUTURE unpaid schedules only.
 * Never rewrites schedules with valid payment allocations or historical/past due dates.
 */
export function previewFutureScheduleUpdate({
  group,
  existingSchedules = [],
  allocations = [],
  nextMonthlyInstallment,
  nextDueDay,
  referenceDate,
}) {
  const refDate =
    referenceDate || getDateStringInTimezone(new Date(), group.timezone || DEFAULT_TIMEZONE);
  const groupSchedules = existingSchedules.filter((s) => s.groupId === group.id);

  const preservedHistorical = [];
  const affectedFuture = [];

  for (const sch of groupSchedules) {
    const validAllocated = getValidAllocatedAmount(sch.id, allocations);
    const isHistorical =
      validAllocated > 0 || sch.dueDate < refDate || sch.cycleNumber < (group.currentCycle || 1);

    if (isHistorical) {
      preservedHistorical.push({
        ...sch,
        reason:
          validAllocated > 0
            ? 'Has recorded payment allocations'
            : sch.dueDate < refDate
            ? 'Past due date'
            : 'Completed/prior cycle',
      });
      continue;
    }

    const updatedDueDate = computeCycleDueDate(group.startMonth, sch.cycleNumber, nextDueDay);
    const updatedExpected = Number(nextMonthlyInstallment);

    if (
      toPaise(sch.expectedAmount) !== toPaise(updatedExpected) ||
      sch.dueDate !== updatedDueDate
    ) {
      affectedFuture.push({
        scheduleId: sch.id,
        memberName: sch.memberName,
        cycleNumber: sch.cycleNumber,
        previousExpected: sch.expectedAmount,
        nextExpected: updatedExpected,
        previousDueDate: sch.dueDate,
        nextDueDate: updatedDueDate,
      });
    }
  }

  return {
    preservedHistorical,
    affectedFuture,
  };
}

export function applyFutureScheduleUpdate({
  group,
  existingSchedules = [],
  allocations = [],
  nextMonthlyInstallment,
  nextDueDay,
  referenceDate,
}) {
  const { affectedFuture, preservedHistorical } = previewFutureScheduleUpdate({
    group,
    existingSchedules,
    allocations,
    nextMonthlyInstallment,
    nextDueDay,
    referenceDate,
  });

  const affectedMap = new Map(affectedFuture.map((item) => [item.scheduleId, item]));
  const refDate =
    referenceDate || getDateStringInTimezone(new Date(), group.timezone || DEFAULT_TIMEZONE);

  const nextSchedules = existingSchedules.map((sch) => {
    const change = affectedMap.get(sch.id);
    if (!change) return sch;
    return hydrateObligation(
      {
        ...sch,
        expectedAmount: change.nextExpected,
        dueDate: change.nextDueDate,
      },
      allocations,
      refDate
    );
  });

  return {
    nextSchedules,
    affectedCount: affectedFuture.length,
    preservedCount: preservedHistorical.length,
    affectedFuture,
  };
}

/**
 * Compute initial payment due date from group configuration.
 */
export function computeInitialPaymentDueDate(group, enrollmentDate) {
  const rule = group.initialPaymentConfig?.dueDateRule || 'on_enrollment';
  const cycle1Date = computeCycleDueDate(group.startMonth, 1, group.dueDay);

  if (rule === 'with_cycle_1') {
    return cycle1Date;
  }
  if (rule === 'before_cycle_1') {
    return addDaysToIsoDate(cycle1Date, -3);
  }
  // on_enrollment
  return enrollmentDate || cycle1Date;
}

/**
 * Preview Initial Payment obligations for eligible group members.
 */
export function previewInitialPaymentObligations({
  group,
  enrollments = [],
  members = [],
  existingInitialObligations = [],
  referenceDate,
  nowIso = new Date().toISOString(),
}) {
  if (!group) return { toCreate: [], skippedDuplicates: 0, skippedInactive: 0 };

  const cfg = group.initialPaymentConfig || { mode: 'none' };
  if (cfg.mode === 'none' || toPaise(cfg.amount) <= 0) {
    return { toCreate: [], skippedDuplicates: 0, skippedInactive: 0 };
  }

  const existingKeys = new Set(
    existingInitialObligations.map((o) => `${o.groupId}::${o.memberId}`)
  );

  const groupEnrollments = enrollments.filter(
    (e) => e.groupId === group.id && e.status === 'active'
  );

  const refDate =
    referenceDate || getDateStringInTimezone(new Date(), group.timezone || DEFAULT_TIMEZONE);

  const toCreate = [];
  let skippedDuplicates = 0;
  let skippedInactive = 0;

  for (const enr of groupEnrollments) {
    const member = members.find((m) => m.id === enr.memberId);
    if (!member) continue;
    if (member.status !== 'active') {
      skippedInactive += 1;
      continue;
    }

    const key = `${group.id}::${member.id}`;
    if (existingKeys.has(key)) {
      skippedDuplicates += 1;
      continue;
    }

    const dueDate = computeInitialPaymentDueDate(group, enr.joinedAt);
    const expectedAmount = fromPaise(toPaise(cfg.amount));
    const status = calculateObligationStatus({
      expectedAmount,
      allocatedAmount: 0,
      dueDate,
      referenceDate: refDate,
    });

    const groupCode = group.id.replace('GRP-', 'G');
    const memberCode = member.id.replace('MEM-', 'M');

    toCreate.push({
      id: `INIT-${groupCode}-${memberCode}`,
      obligationType: 'initial_payment',
      groupId: group.id,
      groupName: group.name,
      memberId: member.id,
      memberName: member.fullName,
      memberPhone: member.phone,
      mode: cfg.mode,
      accountingTreatment: cfg.accountingTreatment,
      dueDateRule: cfg.dueDateRule,
      dueDate,
      expectedAmount,
      allocatedAmount: 0,
      remainingBalance: expectedAmount,
      status,
      notes: cfg.notes || '',
      createdAt: nowIso,
    });

    existingKeys.add(key);
  }

  return {
    toCreate,
    skippedDuplicates,
    skippedInactive,
  };
}

/**
 * Generate a unique sequential receipt number (e.g., RCPT-2612-049 or custom prefix).
 */
export function generateReceiptNumber(
  existingTransactions = [],
  paymentDate = '2026-12-20',
  receiptPrefix = 'RCPT'
) {
  const yy = String(paymentDate).slice(2, 4) || '26';
  const mm = String(paymentDate).slice(5, 7) || '12';
  const cleanPrefix =
    String(receiptPrefix || 'RCPT')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 8) || 'RCPT';
  const prefix = `${cleanPrefix}-${yy}${mm}-`;

  const maxSeq = existingTransactions.reduce((max, t) => {
    if (!t.receiptNumber || t.transactionType !== 'receipt') return max;
    const parts = String(t.receiptNumber).split('-');
    const seq = Number(parts[parts.length - 1]);
    return Number.isFinite(seq) ? Math.max(max, seq) : max;
  }, 48);

  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

/**
 * Create a unique idempotency key for a payment submission attempt.
 */
export function createIdempotencyKey() {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `IDEM-${Date.now()}-${rand}`;
}

/**
 * Validate a payment submission (supports single or multi-obligation allocations).
 */
export function validatePaymentSubmission({
  paymentAmount,
  paymentDate,
  paymentMethod,
  referenceNumber,
  allocationsInput = [],
  obligationsById = new Map(),
  existingTransactions = [],
  processedIdempotencyKeys = new Set(),
  idempotencyKey,
}) {
  const errors = {};

  if (idempotencyKey && processedIdempotencyKeys.has(idempotencyKey)) {
    errors.form = 'Duplicate submission blocked: this payment request was already processed.';
    return errors;
  }

  const amountPaise = toPaise(paymentAmount);
  if (!Number.isFinite(Number(paymentAmount)) || amountPaise <= 0) {
    errors.amount = 'Payment amount must be greater than zero.';
  }

  if (!isValidIsoDate(paymentDate)) {
    errors.paymentDate = 'Enter a valid payment date.';
  }

  if (!PAYMENT_METHODS.includes(paymentMethod)) {
    errors.paymentMethod = 'Select a valid payment method.';
  }

  const trimmedRef = String(referenceNumber || '').trim();
  if (paymentMethod !== 'Cash' && !trimmedRef) {
    errors.referenceNumber = `Transaction reference is required for ${paymentMethod}.`;
  }

  if (trimmedRef && paymentMethod !== 'Cash') {
    const normRef = trimmedRef.toLowerCase();
    const duplicateRef = existingTransactions.find(
      (t) =>
        t.transactionType === 'receipt' &&
        !getReversalForTransaction(t.id, existingTransactions) &&
        String(t.referenceNumber || '').trim().toLowerCase() === normRef
    );
    if (duplicateRef) {
      errors.referenceNumber = `Duplicate transaction reference: already used on ${duplicateRef.receiptNumber} (${duplicateRef.memberName}).`;
    }
  }

  if (!Array.isArray(allocationsInput) || allocationsInput.length === 0) {
    errors.allocations = 'Select at least one obligation to allocate this payment.';
    return errors;
  }

  let totalAllocatedPaise = 0;
  const seenObligations = new Set();

  for (const item of allocationsInput) {
    if (seenObligations.has(item.obligationId)) {
      errors.allocations = 'Each obligation can only appear once per payment allocation.';
      break;
    }
    seenObligations.add(item.obligationId);

    const obligation = obligationsById.get(item.obligationId);
    if (!obligation) {
      errors.allocations = `Obligation ${item.obligationId} was not found.`;
      break;
    }

    const allocPaise = toPaise(item.amount);
    if (!Number.isFinite(Number(item.amount)) || allocPaise <= 0) {
      errors.allocations = 'Each allocated amount must be greater than zero.';
      break;
    }

    const remainingPaise = toPaise(obligation.remainingBalance);
    if (allocPaise > remainingPaise) {
      errors.amount = `Allocation exceeds remaining balance of ₹${fromPaise(remainingPaise)} on ${obligation.id}.`;
      break;
    }

    totalAllocatedPaise += allocPaise;
  }

  if (!errors.amount && !errors.allocations) {
    if (totalAllocatedPaise > amountPaise) {
      errors.allocations = 'Sum of allocations cannot exceed total payment amount.';
    } else if (totalAllocatedPaise !== amountPaise) {
      errors.allocations = 'Total allocated amount must equal the payment amount received.';
    }
  }

  return errors;
}

/**
 * Process a validated payment into immutable PaymentTransaction + PaymentAllocation records.
 */
export function processPaymentTransaction({
  memberId,
  memberName,
  paymentAmount,
  paymentDate,
  paymentMethod,
  referenceNumber,
  notes,
  idempotencyKey,
  recordedBy,
  allocationsInput = [],
  existingTransactions = [],
  existingAllocations = [],
  obligations = [],
  processedIdempotencyKeys = new Set(),
  referenceDate,
  receiptPrefix = 'RCPT',
  nowIso = new Date().toISOString(),
}) {
  const hydratedMap = new Map();
  for (const ob of obligations) {
    hydratedMap.set(ob.id, hydrateObligation(ob, existingAllocations, referenceDate));
  }

  const errors = validatePaymentSubmission({
    paymentAmount,
    paymentDate,
    paymentMethod,
    referenceNumber,
    allocationsInput,
    obligationsById: hydratedMap,
    existingTransactions,
    processedIdempotencyKeys,
    idempotencyKey,
  });

  if (Object.keys(errors).length > 0) {
    const firstMsg = errors.form || errors.amount || errors.referenceNumber || errors.allocations || Object.values(errors)[0];
    const err = new Error(firstMsg);
    err.validationErrors = errors;
    throw err;
  }

  const nextSeq =
    existingTransactions.reduce((max, t) => {
      const num = Number(String(t.id || '').replace(/\D/g, ''));
      return Number.isFinite(num) ? Math.max(max, num) : max;
    }, 9048) + 1;

  const txnId = `TXN-${nextSeq}`;
  const receiptNumber = generateReceiptNumber(existingTransactions, paymentDate, receiptPrefix);
  const firstOb = hydratedMap.get(allocationsInput[0].obligationId);
  const uniqueGroups = Array.from(
    new Set(allocationsInput.map((a) => hydratedMap.get(a.obligationId)?.groupName).filter(Boolean))
  );

  // Determine whether all targeted obligations become fully paid after this allocation
  const allTargetsSettled = allocationsInput.every((item) => {
    const ob = hydratedMap.get(item.obligationId);
    return toPaise(ob.remainingBalance) - toPaise(item.amount) === 0;
  });

  const newTransaction = {
    id: txnId,
    receiptNumber,
    transactionType: 'receipt',
    memberId,
    memberName,
    groupId: firstOb?.groupId || '',
    groupName: uniqueGroups.length > 1 ? `${uniqueGroups[0]} +${uniqueGroups.length - 1}` : uniqueGroups[0] || '',
    cycleNumber: firstOb?.cycleNumber || null,
    amount: fromPaise(toPaise(paymentAmount)),
    paymentDate,
    paymentMethod,
    referenceNumber:
      String(referenceNumber || '').trim() || `CASH-${receiptNumber.split('-').pop()}`,
    receivedAt: `${paymentDate}T12:00:00Z`,
    recordedAt: nowIso,
    recordedBy: recordedBy || 'Organizer Admin',
    idempotencyKey: idempotencyKey || createIdempotencyKey(),
    status: allTargetsSettled ? 'completed' : 'partial',
    notes: String(notes || '').trim(),
  };

  let alcSeq =
    existingAllocations.reduce((max, a) => {
      const num = Number(String(a.id || '').replace(/\D/g, ''));
      return Number.isFinite(num) ? Math.max(max, num) : max;
    }, 500) + 1;

  const newAllocations = allocationsInput.map((item) => {
    const ob = hydratedMap.get(item.obligationId);
    const alcId = `ALC-${alcSeq++}`;
    return {
      id: alcId,
      allocationType: 'payment',
      transactionId: txnId,
      obligationId: ob.id,
      obligationType: ob.obligationType || 'installment',
      scheduleId: ob.id,
      groupId: ob.groupId,
      groupName: ob.groupName,
      cycleNumber: ob.cycleNumber || null,
      allocatedAmount: fromPaise(toPaise(item.amount)),
      createdAt: nowIso,
    };
  });

  return {
    transaction: newTransaction,
    allocations: newAllocations,
    idempotencyKey: newTransaction.idempotencyKey,
  };
}

/**
 * Create a compensating reversal transaction and compensating negative allocations
 * without modifying or deleting the original transaction or its original allocations.
 */
export function createCompensatingReversal({
  originalTransactionId,
  reason,
  recordedBy,
  existingTransactions = [],
  existingAllocations = [],
  nowIso = new Date().toISOString(),
}) {
  const original = existingTransactions.find((t) => t.id === originalTransactionId);
  if (!original) {
    throw new Error('Original payment transaction not found.');
  }
  if (original.transactionType !== 'receipt') {
    throw new Error('Only receipt transactions can be reversed.');
  }
  if (getReversalForTransaction(original.id, existingTransactions)) {
    throw new Error(`Transaction ${original.receiptNumber} has already been reversed.`);
  }

  const trimmedReason = String(reason || '').trim();
  if (trimmedReason.length < 5) {
    throw new Error('Provide a clear reversal reason (at least 5 characters).');
  }

  const originalAllocations = existingAllocations.filter(
    (a) => a.transactionId === original.id && a.allocationType !== 'reversal'
  );

  const reversalTxnId = `TXN-REV-${original.id.replace('TXN-', '')}`;
  const reversalReceiptNo = `REV-${original.receiptNumber}`;

  const reversalTransaction = {
    id: reversalTxnId,
    receiptNumber: reversalReceiptNo,
    transactionType: 'reversal',
    reversedTransactionId: original.id,
    reversedReceiptNumber: original.receiptNumber,
    memberId: original.memberId,
    memberName: original.memberName,
    groupId: original.groupId,
    groupName: original.groupName,
    cycleNumber: original.cycleNumber,
    amount: original.amount,
    paymentDate: nowIso.slice(0, 10),
    paymentMethod: original.paymentMethod,
    referenceNumber: `REV-${original.referenceNumber}`,
    receivedAt: nowIso,
    recordedAt: nowIso,
    recordedBy: recordedBy || 'Organizer Admin',
    status: 'reversed',
    reason: trimmedReason,
    notes: `Compensating reversal for ${original.receiptNumber}: ${trimmedReason}`,
  };

  let alcSeq =
    existingAllocations.reduce((max, a) => {
      const num = Number(String(a.id || '').replace(/\D/g, ''));
      return Number.isFinite(num) ? Math.max(max, num) : max;
    }, 500) + 1;

  const reversalAllocations = originalAllocations.map((origAlc) => ({
    id: `ALC-${alcSeq++}`,
    allocationType: 'reversal',
    reversedAllocationId: origAlc.id,
    transactionId: reversalTxnId,
    obligationId: origAlc.obligationId || origAlc.scheduleId,
    obligationType: origAlc.obligationType || 'installment',
    scheduleId: origAlc.scheduleId || origAlc.obligationId,
    groupId: origAlc.groupId,
    groupName: origAlc.groupName,
    cycleNumber: origAlc.cycleNumber,
    allocatedAmount: -Math.abs(origAlc.allocatedAmount),
    createdAt: nowIso,
  }));

  return {
    reversalTransaction,
    reversalAllocations,
    affectedObligationIds: Array.from(
      new Set(reversalAllocations.map((a) => a.obligationId))
    ),
  };
}
