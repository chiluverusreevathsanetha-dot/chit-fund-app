import { cn } from '../../utils/formatters';

const TONE_MAP = {
  neutral: 'text-ink-secondary',
  success: 'text-status-success',
  warning: 'text-[#9A6A12]',
  danger: 'text-status-danger',
};

const DOT_MAP = {
  neutral: 'bg-ink-secondary',
  success: 'bg-status-success',
  warning: 'bg-status-warning',
  danger: 'bg-status-danger',
};

/**
 * MetricCard displays a single financial figure, label, and explicit comparison context.
 */
export function MetricCard({
  label,
  value,
  comparison,
  tone = 'neutral',
  className,
  onClick,
}) {
  const Wrapper = onClick ? 'button' : 'div';

  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn(
        'flex w-full flex-col justify-between rounded-card border border-border bg-surface p-5 text-left shadow-card',
        onClick
          ? 'transition-[border-color,background-color] duration-150 ease-fintech hover:border-border-strong focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/30'
          : '',
        className
      )}
    >
      <span className="text-[13px] font-medium leading-5 text-ink-secondary">{label}</span>
      <span className="mt-3 text-[28px] font-semibold leading-8 tracking-[-0.02em] text-ink-primary tabular-nums">
        {value}
      </span>
      {comparison ? (
        <div className={cn('mt-3 flex items-center gap-2 text-xs font-medium', TONE_MAP[tone])}>
          <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', DOT_MAP[tone])} aria-hidden="true" />
          <span>{comparison}</span>
        </div>
      ) : null}
    </Wrapper>
  );
}
