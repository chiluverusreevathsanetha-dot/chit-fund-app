const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const shortDateFormatter = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit',
  month: 'short',
});

/**
 * Format a rupee amount consistently in Indian numbering format (e.g. ₹1,45,000).
 */
export function formatCurrency(amount) {
  const numeric = Number(amount);
  if (!Number.isFinite(numeric)) return '₹0';
  return inrFormatter.format(Math.round(numeric));
}

/**
 * Format an ISO date string into DD MMM YYYY (e.g. 20 Dec 2026).
 */
export function formatDate(isoString) {
  if (!isoString) return '—';
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return '—';
  return dateFormatter.format(parsed);
}

/**
 * Format an ISO date string into DD MMM (e.g. 20 Dec).
 */
export function formatShortDate(isoString) {
  if (!isoString) return '—';
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return '—';
  return shortDateFormatter.format(parsed);
}

/**
 * Format a timestamp into concise relative wording for recent activity.
 */
export function formatRelativeTime(isoString, referenceNow = new Date()) {
  if (!isoString) return '';
  const target = new Date(isoString);
  if (Number.isNaN(target.getTime())) return '';
  const diffMinutes = Math.round((referenceNow.getTime() - target.getTime()) / 60000);
  if (diffMinutes < 1) return 'Just now';
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.round(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.round(diffHours / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  return formatShortDate(isoString);
}

/**
 * Format a YYYY-MM string into MMM YYYY (e.g. May 2026).
 */
export function formatMonthYear(ymString) {
  if (!/^\d{4}-\d{2}$/.test(ymString || '')) return '—';
  const [year, month] = ymString.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, 1));
  return new Intl.DateTimeFormat('en-IN', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function cn(...classes) {
  return classes.filter(Boolean).join(' ');
}
