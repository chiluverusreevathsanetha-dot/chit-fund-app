import { cn } from '../../utils/formatters';

const STATUS_STYLES = {
  paid: {
    wrapper: 'bg-status-success-bg border-[#CBEAD9] text-[#116B49]',
    dot: 'bg-status-success',
    label: 'Paid',
  },
  completed: {
    wrapper: 'bg-status-success-bg border-[#CBEAD9] text-[#116B49]',
    dot: 'bg-status-success',
    label: 'Completed',
  },
  disbursed: {
    wrapper: 'bg-status-success-bg border-[#CBEAD9] text-[#116B49]',
    dot: 'bg-status-success',
    label: 'Disbursed',
  },
  active: {
    wrapper: 'bg-status-success-bg border-[#CBEAD9] text-[#116B49]',
    dot: 'bg-status-success',
    label: 'Active',
  },
  inactive: {
    wrapper: 'bg-[#F1F4F8] border-border text-ink-secondary',
    dot: 'bg-ink-secondary',
    label: 'Inactive',
  },
  draft: {
    wrapper: 'bg-[#F1F4F8] border-border text-ink-primary',
    dot: 'bg-ink-secondary',
    label: 'Draft',
  },
  paused: {
    wrapper: 'bg-status-warning-bg border-[#F3DFB5] text-[#8F6210]',
    dot: 'bg-status-warning',
    label: 'Paused',
  },
  partial: {
    wrapper: 'bg-status-warning-bg border-[#F3DFB5] text-[#8F6210]',
    dot: 'bg-status-warning',
    label: 'Partial',
  },
  pending: {
    wrapper: 'bg-status-warning-bg border-[#F3DFB5] text-[#8F6210]',
    dot: 'bg-status-warning',
    label: 'Pending',
  },
  queued: {
    wrapper: 'bg-brand-subtle border-[#D3E0FA] text-[#2452BF]',
    dot: 'bg-brand',
    label: 'Queued (simulated)',
  },
  processing: {
    wrapper: 'bg-brand-subtle border-[#D3E0FA] text-[#2452BF]',
    dot: 'bg-brand',
    label: 'Processing (simulated)',
  },
  sent_simulated: {
    wrapper: 'bg-brand-subtle border-[#D3E0FA] text-[#2452BF]',
    dot: 'bg-brand',
    label: 'Sent (simulated)',
  },
  delivered_simulated: {
    wrapper: 'bg-status-success-bg border-[#CBEAD9] text-[#116B49]',
    dot: 'bg-status-success',
    label: 'Delivered (simulated)',
  },
  cancelled: {
    wrapper: 'bg-[#F1F4F8] border-border text-ink-secondary',
    dot: 'bg-ink-secondary',
    label: 'Cancelled',
  },
  scheduled: {
    wrapper: 'bg-[#F1F4F8] border-border text-ink-primary',
    dot: 'bg-ink-secondary',
    label: 'Scheduled',
  },
  open: {
    wrapper: 'bg-brand-subtle border-[#D3E0FA] text-[#2452BF]',
    dot: 'bg-brand',
    label: 'Open',
  },
  in_progress: {
    wrapper: 'bg-status-warning-bg border-[#F3DFB5] text-[#8F6210]',
    dot: 'bg-status-warning',
    label: 'In progress',
  },
  pending_review: {
    wrapper: 'bg-status-warning-bg border-[#F3DFB5] text-[#8F6210]',
    dot: 'bg-status-warning',
    label: 'Pending review',
  },
  confirmed: {
    wrapper: 'bg-status-success-bg border-[#CBEAD9] text-[#116B49]',
    dot: 'bg-status-success',
    label: 'Confirmed',
  },
  upcoming: {
    wrapper: 'bg-[#F1F4F8] border-border text-ink-primary',
    dot: 'bg-ink-secondary',
    label: 'Upcoming',
  },
  approved: {
    wrapper: 'bg-brand-subtle border-[#D3E0FA] text-[#2452BF]',
    dot: 'bg-brand',
    label: 'Approved',
  },
  overdue: {
    wrapper: 'bg-status-danger-bg border-[#F6D0D0] text-[#B33939]',
    dot: 'bg-status-danger',
    label: 'Overdue',
  },
  failed: {
    wrapper: 'bg-status-danger-bg border-[#F6D0D0] text-[#B33939]',
    dot: 'bg-status-danger',
    label: 'Failed',
  },
  reversed: {
    wrapper: 'bg-[#F1F4F8] border-border text-ink-secondary',
    dot: 'bg-ink-secondary',
    label: 'Reversed',
  },
};

export function StatusBadge({ status = 'upcoming', label, className }) {
  const key = String(status).toLowerCase();
  const config = STATUS_STYLES[key] || {
    wrapper: 'bg-[#F1F4F8] border-border text-ink-primary',
    dot: 'bg-ink-secondary',
    label: status,
  };

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-0.5 text-xs font-medium leading-4 whitespace-nowrap',
        config.wrapper,
        className
      )}
    >
      <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', config.dot)} aria-hidden="true" />
      <span>{label || config.label}</span>
    </span>
  );
}
