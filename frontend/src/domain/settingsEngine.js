/**
 * Pure Application Settings schema and validation (Phase 6).
 * Preserves historical dates and issued receipt numbers when preferences change.
 */

import { isValidIndianPhone } from './memberGroupValidation.js';

export const VALID_TIMEZONES = [
  'Asia/Kolkata',
  'Asia/Dubai',
  'Asia/Singapore',
  'UTC',
];

export const VALID_DATE_FORMATS = ['DD MMM YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD'];

export const INITIAL_APP_SETTINGS = {
  organization: {
    organizationName: 'Sri Lakshmi Chit Funds',
    organizerName: 'Suresh Narayanan',
    contactPhone: '+91 98450 11000',
    contactEmail: 'admin@chitmanager.in',
    address: '24, Commercial Street, Shivajinagar, Bengaluru 560001',
    logoDataUrl: '',
  },
  financial: {
    currency: 'INR',
    currencyLocale: 'en-IN',
    applicationTimezone: 'Asia/Kolkata',
    dateDisplayFormat: 'DD MMM YYYY',
    showPaiseDecimals: false,
  },
  receipt: {
    receiptPrefix: 'RCPT',
    numberingFormat: 'RCPT-YYMM-XXX',
    showOrgAddressOnReceipt: true,
    footerText: 'Thank you for your timely contribution. Subject to realization for cheques.',
    printPaperSize: 'A4',
  },
  notifications: {
    mockModeOnly: true,
    defaultChannel: 'SMS',
    enableUpcomingDue: true,
    enableOverdue: true,
    enablePaymentConfirmation: true,
    enableAuctionUpdates: true,
    enablePayoutUpdates: true,
  },
  preferences: {
    dashboardDefaultPeriod: '2026-12',
    tablePageSize: 10,
    defaultDateRangeDays: 30,
    requireConfirmationOnPayment: true,
  },
};

export function validateSettings(settings) {
  const errors = {};
  const org = settings?.organization || {};
  const fin = settings?.financial || {};
  const rec = settings?.receipt || {};
  const pref = settings?.preferences || {};

  if (!String(org.organizationName || '').trim()) {
    errors.organizationName = 'Organization name is required.';
  }
  if (!String(org.organizerName || '').trim()) {
    errors.organizerName = 'Organizer name is required.';
  }
  if (!String(org.contactPhone || '').trim() || !isValidIndianPhone(org.contactPhone)) {
    errors.contactPhone = 'Enter a valid 10-digit Indian contact phone number.';
  }
  const email = String(org.contactEmail || '').trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.contactEmail = 'Enter a valid contact email address.';
  }

  if (!VALID_TIMEZONES.includes(fin.applicationTimezone)) {
    errors.applicationTimezone = 'Select a supported application timezone.';
  }
  if (!VALID_DATE_FORMATS.includes(fin.dateDisplayFormat)) {
    errors.dateDisplayFormat = 'Select a valid date display format.';
  }

  const prefix = String(rec.receiptPrefix || '').trim();
  if (!/^[A-Z0-9]{2,8}$/.test(prefix)) {
    errors.receiptPrefix = 'Receipt prefix must be 2–8 uppercase letters or digits.';
  }

  const pageSize = Number(pref.tablePageSize);
  if (!Number.isInteger(pageSize) || pageSize < 5 || pageSize > 50) {
    errors.tablePageSize = 'Table page size must be between 5 and 50 rows.';
  }

  return errors;
}
