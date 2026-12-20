import { forwardRef, useId } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../utils/formatters';

export const Select = forwardRef(function Select(
  {
    label,
    hint,
    error,
    options = [],
    placeholder,
    id: providedId,
    className,
    containerClassName,
    required = false,
    children,
    ...props
  },
  ref
) {
  const generatedId = useId();
  const selectId = providedId || generatedId;
  const errorId = error ? `${selectId}-error` : undefined;
  const hintId = !error && hint ? `${selectId}-hint` : undefined;

  return (
    <div className={cn('flex flex-col gap-1.5', containerClassName)}>
      {label ? (
        <label htmlFor={selectId} className="text-[13px] font-medium leading-4 text-ink-primary">
          {label}
          {required ? <span className="ml-0.5 text-status-danger">*</span> : null}
        </label>
      ) : null}

      <div className="relative">
        <select
          ref={ref}
          id={selectId}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={errorId || hintId}
          required={required}
          className={cn(
            'h-9 w-full appearance-none rounded-control border bg-surface pl-3 pr-9 text-sm text-ink-primary transition-[border-color,box-shadow] duration-150 ease-fintech focus:outline-none focus:ring-2',
            error
              ? 'border-status-danger focus:border-status-danger focus:ring-status-danger/20'
              : 'border-border hover:border-border-strong focus:border-brand focus:ring-brand/20',
            'disabled:cursor-not-allowed disabled:bg-canvas disabled:text-ink-secondary',
            className
          )}
          {...props}
        >
          {placeholder ? <option value="">{placeholder}</option> : null}
          {options.length > 0
            ? options.map((opt) => (
                <option key={opt.value} value={opt.value} disabled={opt.disabled}>
                  {opt.label}
                </option>
              ))
            : children}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-secondary"
          strokeWidth={1.5}
          aria-hidden="true"
        />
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
