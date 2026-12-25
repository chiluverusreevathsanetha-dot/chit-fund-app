import { forwardRef } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../../utils/formatters';

const VARIANT_CLASSES = {
  primary:
    'bg-brand text-white border border-brand hover:bg-brand-hover hover:border-brand-hover focus-visible:ring-brand/30 disabled:bg-raised disabled:border-border disabled:text-ink-secondary',
  secondary:
    'bg-surface text-ink-primary border border-border hover:bg-raised/60 hover:border-border-strong focus-visible:ring-brand/25 disabled:bg-canvas disabled:text-ink-secondary',
  ghost:
    'bg-transparent text-ink-secondary border border-transparent hover:bg-raised/70 hover:text-ink-primary focus-visible:ring-brand/25 disabled:opacity-50',
  danger:
    'bg-status-danger text-white border border-status-danger hover:bg-[#C24141] hover:border-[#C24141] focus-visible:ring-status-danger/30 disabled:bg-raised disabled:border-border disabled:text-ink-secondary',
};

const SIZE_CLASSES = {
  sm: 'h-8 px-3 text-xs gap-1.5',
  md: 'h-9 px-4 text-sm gap-2',
  lg: 'h-10 px-5 text-sm gap-2',
};

export const Button = forwardRef(function Button(
  {
    variant = 'primary',
    size = 'md',
    type = 'button',
    loading = false,
    disabled = false,
    leftIcon: LeftIcon,
    rightIcon: RightIcon,
    className,
    children,
    ...props
  },
  ref
) {
  const isDisabled = disabled || loading;

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      className={cn(
        'inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-control font-medium transition-[background-color,border-color,color,transform] duration-150 ease-fintech focus:outline-none focus-visible:ring-2 active:scale-[0.98] disabled:cursor-not-allowed disabled:active:scale-100',
        VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary,
        SIZE_CLASSES[size] || SIZE_CLASSES.md,
        className
      )}
      {...props}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} aria-hidden="true" />
      ) : LeftIcon ? (
        <LeftIcon className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
      ) : null}
      {children}
      {!loading && RightIcon ? (
        <RightIcon className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
      ) : null}
    </button>
  );
});
