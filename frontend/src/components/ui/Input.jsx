import { forwardRef, useId } from 'react';
import { cn } from '../../utils/formatters';

export const Input = forwardRef(function Input(
  {
    label,
    hint,
    error,
    leftAdornment,
    rightAdornment,
    leftIcon: LeftIcon,
    id: providedId,
    className,
    containerClassName,
    required = false,
    ...props
  },
  ref
) {
  const generatedId = useId();
  const inputId = providedId || generatedId;
  const errorId = error ? `${inputId}-error` : undefined;
  const hintId = !error && hint ? `${inputId}-hint` : undefined;

  const iconNode =
    leftAdornment ||
    (LeftIcon ? <LeftIcon className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" /> : null);

  return (
    <div className={cn('flex flex-col gap-1.5', containerClassName)}>
      {label ? (
        <label htmlFor={inputId} className="text-[13px] font-medium leading-4 text-ink-primary">
          {label}
          {required ? <span className="ml-0.5 text-status-danger">*</span> : null}
        </label>
      ) : null}

      <div className="relative flex items-center">
        {iconNode ? (
          <span className="pointer-events-none absolute left-3 flex items-center text-sm text-ink-secondary">
            {iconNode}
          </span>
        ) : null}

        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={errorId || hintId}
          required={required}
          className={cn(
            'h-9 w-full rounded-control border bg-surface px-3 text-sm text-ink-primary placeholder:text-ink-muted transition-[border-color,box-shadow] duration-150 ease-fintech focus:outline-none focus:ring-2',
            error
              ? 'border-status-danger focus:border-status-danger focus:ring-status-danger/20'
              : 'border-border hover:border-border-strong focus:border-brand focus:ring-brand/20',
            iconNode ? 'pl-8' : '',
            rightAdornment ? 'pr-8' : '',
            'disabled:cursor-not-allowed disabled:bg-canvas disabled:text-ink-secondary',
            className
          )}
          {...props}
        />

        {rightAdornment ? (
          <span className="pointer-events-none absolute right-3 flex items-center text-sm text-ink-secondary">
            {rightAdornment}
          </span>
        ) : null}
      </div>

      {error ? (
        <p id={errorId} className="text-xs font-medium text-status-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-xs text-ink-secondary">
          {hint}
        </p>
      ) : null}
    </div>
  );
});
