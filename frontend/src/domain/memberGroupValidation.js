import { formatCurrency } from '../utils/formatters.js';

/**
 * Normalize an Indian phone input to a 10-digit mobile string when possible.
 */
export function normalizePhoneDigits(rawPhone = '') {
  const digits = String(rawPhone).replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

/**
 * Validate Indian 10-digit mobile number (starts with 6-9).
 */
export function isValidIndianPhone(rawPhone = '') {
  const normalized = normalizePhoneDigits(rawPhone);
  return /^[6-9]\d{9}$/.test(normalized);
}

/**
 * Format a valid 10-digit mobile number consistently as "+91 XXXXX XXXXX".
 */
export function formatIndianPhone(rawPhone = '') {
  const normalized = normalizePhoneDigits(rawPhone);
  if (/^[6-9]\d{9}$/.test(normalized)) {
    return `+91 ${normalized.slice(0, 5)} ${normalized.slice(5)}`;
  }
  return String(rawPhone).trim();
}

/**
 * Validate member form fields and check duplicate phone numbers.
 */
export function validateMemberForm(form, existingMembers = [], editingMemberId = null) {
  const errors = {};
  const fullName = String(form.fullName || '').trim();
  const phone = String(form.phone || '').trim();
  const alternatePhone = String(form.alternatePhone || '').trim();

  if (!fullName) {
    errors.fullName = 'Full name is required.';
  } else if (fullName.length < 2) {
    errors.fullName = 'Full name must be at least 2 characters.';
  }

  if (!phone) {
    errors.phone = 'Phone number is required.';
  } else if (!isValidIndianPhone(phone)) {
    errors.phone = 'Enter a valid 10-digit Indian mobile number (e.g. 98450 21490).';
  } else {
    const normalizedInput = normalizePhoneDigits(phone);
    const duplicate = existingMembers.find(
      (m) => m.id !== editingMemberId && normalizePhoneDigits(m.phone) === normalizedInput
    );
    if (duplicate) {
      errors.phone = `Phone number already belongs to ${duplicate.fullName} (${duplicate.id}).`;
    }
  }

  if (alternatePhone) {
    if (!isValidIndianPhone(alternatePhone)) {
      errors.alternatePhone = 'Enter a valid 10-digit Indian mobile number or leave blank.';
    } else if (
      phone &&
      normalizePhoneDigits(alternatePhone) === normalizePhoneDigits(phone)
    ) {
      errors.alternatePhone = 'Alternate phone must be different from primary phone.';
    }
  }

  return errors;
}

/**
 * Compute inclusive months between two YYYY-MM strings.
 */
export function getInclusiveMonthCount(startMonth, endMonth) {
  if (!/^\d{4}-\d{2}$/.test(startMonth || '') || !/^\d{4}-\d{2}$/.test(endMonth || '')) {
    return 0;
  }
  const [sy, sm] = startMonth.split('-').map(Number);
  const [ey, em] = endMonth.split('-').map(Number);
  return (ey - sy) * 12 + (em - sm) + 1;
}

/**
 * Add (months - 1) to a YYYY-MM startMonth to produce the corresponding inclusive endMonth.
 */
export function computeEndMonth(startMonth, memberCount) {
  if (!/^\d{4}-\d{2}$/.test(startMonth || '') || !Number.isFinite(Number(memberCount)) || Number(memberCount) < 1) {
    return '';
  }
  const [sy, sm] = startMonth.split('-').map(Number);
  const totalMonths = sy * 12 + (sm - 1) + (Number(memberCount) - 1);
  const ey = Math.floor(totalMonths / 12);
  const em = (totalMonths % 12) + 1;
  return `${ey}-${String(em).padStart(2, '0')}`;
}

/**
 * Validate Step 1 (Basic Details) of the Create/Edit Chit Group Wizard.
 */
export function validateGroupStep1(draft, existingGroups = [], editingGroupId = null) {
  const errors = {};
  const name = String(draft.name || '').trim();
  if (!name) {
    errors.name = 'Group name is required.';
  } else if (name.length < 3) {
    errors.name = 'Group name must be at least 3 characters.';
  } else {
    const duplicate = existingGroups.find(
      (g) => g.id !== editingGroupId && g.name.trim().toLowerCase() === name.toLowerCase()
    );
    if (duplicate) {
      errors.name = `A chit group named "${duplicate.name}" already exists.`;
    }
  }

  if (draft.type !== 'Friendship' && draft.type !== 'Auction') {
    errors.type = 'Select Friendship Chit or Auction Chit.';
  }

  return errors;
}

/**
 * Validate Step 2 (Financial Configuration) for internal consistency.
 */
export function validateGroupStep2(draft) {
  const errors = {};
  const chitAmount = Number(draft.chitAmount);
  const memberCount = Number(draft.memberCount);
  const monthlyInstallment = Number(draft.monthlyInstallment);
  const dueDay = Number(draft.dueDay);

  if (!Number.isFinite(chitAmount) || chitAmount <= 0) {
    errors.chitAmount = 'Total chit amount must be greater than zero.';
  }

  if (!Number.isInteger(memberCount) || memberCount < 2 || memberCount > 100) {
    errors.memberCount = 'Number of members must be a whole number between 2 and 100.';
  }

  if (!Number.isFinite(monthlyInstallment) || monthlyInstallment <= 0) {
    errors.monthlyInstallment = 'Monthly installment must be greater than zero.';
  }

  if (
    Number.isFinite(chitAmount) &&
    chitAmount > 0 &&
    Number.isInteger(memberCount) &&
    memberCount >= 2 &&
    Number.isFinite(monthlyInstallment) &&
    monthlyInstallment > 0
  ) {
    const expectedPool = memberCount * monthlyInstallment;
    if (Math.round(expectedPool) !== Math.round(chitAmount)) {
      errors.monthlyInstallment = `Monthly installment (${formatCurrency(
        monthlyInstallment
      )}) × ${memberCount} members = ${formatCurrency(
        expectedPool
      )}, which must match Total chit amount (${formatCurrency(chitAmount)}).`;
    }
  }

  if (!/^\d{4}-\d{2}$/.test(draft.startMonth || '')) {
    errors.startMonth = 'Select a valid start month.';
  }

  if (!/^\d{4}-\d{2}$/.test(draft.endMonth || '')) {
    errors.endMonth = 'Select a valid end month.';
  }

  if (!errors.startMonth && !errors.endMonth) {
    const months = getInclusiveMonthCount(draft.startMonth, draft.endMonth);
    if (months < 1) {
      errors.endMonth = 'End month cannot be earlier than start month.';
    } else if (Number.isInteger(memberCount) && memberCount >= 2 && months !== memberCount) {
      errors.endMonth = `Period spans ${months} months, but ${memberCount} members require ${memberCount} monthly cycles (1 cycle per member).`;
    }
  }

  if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 28) {
    errors.dueDay = 'Fixed due day must be between 1 and 28 so every month is valid.';
  }

  return errors;
}

/**
 * Validate Step 3 (Initial Payment Configuration).
 */
export function validateGroupStep3(draft) {
  const errors = {};
  const cfg = draft.initialPaymentConfig || {};
  const mode = cfg.mode || 'none';

  if (!['none', 'optional', 'mandatory'].includes(mode)) {
    errors.mode = 'Select a valid initial payment mode.';
    return errors;
  }

  if (mode !== 'none') {
    const amount = Number(cfg.amount);
    const chitAmount = Number(draft.chitAmount);
    const monthlyInstallment = Number(draft.monthlyInstallment);

    if (!Number.isFinite(amount) || amount <= 0) {
      errors.amount = 'Initial payment amount must be greater than zero.';
    } else if (
      cfg.accountingTreatment === 'included_in_first_installment' &&
      Number.isFinite(monthlyInstallment) &&
      amount > monthlyInstallment
    ) {
      errors.amount = `Cannot exceed Cycle 1 installment (${formatCurrency(
        monthlyInstallment
      )}) when included in the first installment.`;
    } else if (Number.isFinite(chitAmount) && chitAmount > 0 && amount >= chitAmount) {
      errors.amount = 'Initial payment must be less than the total chit amount.';
    }

    if (!cfg.dueDateRule) {
      errors.dueDateRule = 'Select a due-date rule for the initial payment.';
    }

    if (!cfg.accountingTreatment) {
      errors.accountingTreatment = 'Select an accounting treatment.';
    }
  }

  return errors;
}

/**
 * Validate Step 4 (Group-specific rules).
 */
export function validateGroupStep4(draft) {
  const errors = {};
  const rules = draft.rules || {};

  if (draft.type === 'Friendship') {
    if (!rules.recipientSelectionRule) {
      errors.recipientSelectionRule = 'Select a recipient selection rule.';
    }
    if (!rules.postReceiptContributionRule) {
      errors.postReceiptContributionRule = 'Select a post-receipt contribution rule.';
    }
  } else if (draft.type === 'Auction') {
    const commVal = Number(rules.commissionValue);
    if (!rules.commissionType) {
      errors.commissionType = 'Select a commission basis.';
    }
    if (!Number.isFinite(commVal) || commVal < 0) {
      errors.commissionValue = 'Commission cannot be negative.';
    } else if (rules.commissionType === 'percentage_of_chit' && commVal > 25) {
      errors.commissionValue = 'Commission percentage cannot exceed 25%.';
    }

    if (!rules.dividendDistributionRule) {
      errors.dividendDistributionRule = 'Select how dividends are distributed.';
    }
    if (!rules.roundingRule) {
      errors.roundingRule = 'Select a rounding rule.';
    }
    if (!rules.winnerEligibility) {
      errors.winnerEligibility = 'Select winner eligibility criteria.';
    }

    const cooldown = Number(rules.cooldownCycles);
    if (!Number.isInteger(cooldown) || cooldown < 0 || cooldown > 12) {
      errors.cooldownCycles = 'Cooldown cycles must be a whole number between 0 and 12.';
    }
  }

  return errors;
}

/**
 * Validate Step 5 (Member assignment).
 */
export function validateGroupStep5(draft) {
  const errors = {};
  const assigned = draft.assignedMemberIds || [];
  const memberCount = Number(draft.memberCount) || 0;

  if (assigned.length === 0) {
    errors.assignedMemberIds = 'Assign at least one member to this chit group.';
  } else if (new Set(assigned).size !== assigned.length) {
    errors.assignedMemberIds = 'Duplicate member assignments are not allowed.';
  } else if (memberCount > 0 && assigned.length > memberCount) {
    errors.assignedMemberIds = `Assigned ${assigned.length} members, which exceeds the configured capacity of ${memberCount}.`;
  }

  return errors;
}

export const INITIAL_PAYMENT_MODE_LABELS = {
  none: 'No initial payment',
  optional: 'Optional initial payment',
  mandatory: 'Mandatory initial payment',
};

export const INITIAL_PAYMENT_DUE_LABELS = {
  on_enrollment: 'Due on enrollment',
  before_cycle_1: 'Due 3 days before Cycle 1',
  with_cycle_1: 'Due on Cycle 1 due date',
};

export const ACCOUNTING_TREATMENT_LABELS = {
  refundable: 'Refundable security deposit',
  adjustable: 'Adjustable against final installment',
  separate_charge: 'Separate administrative charge',
  included_in_first_installment: 'Included in first installment (no double-count)',
};
