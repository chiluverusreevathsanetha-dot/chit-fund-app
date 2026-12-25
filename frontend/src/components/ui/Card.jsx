import { cn } from '../../utils/formatters';

export function Card({ className, children, ...props }) {
  return (
    <section
      className={cn('rounded-card border border-border bg-surface shadow-card', className)}
      {...props}
    >
      {children}
    </section>
  );
}

export function CardHeader({ className, children, action }) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4',
        className
      )}
    >
      <div className="min-w-[200px] flex-1">{children}</div>
      {action ? (
        <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2">{action}</div>
      ) : null}
    </div>
  );
}

export function CardTitle({ className, children }) {
  return (
    <h2 className={cn('text-[15px] font-semibold leading-5 text-ink-primary', className)}>
      {children}
    </h2>
  );
}

export function CardDescription({ className, children }) {
  return (
    <p className={cn('mt-1 text-[13px] leading-5 text-ink-secondary', className)}>{children}</p>
  );
}

export function CardContent({ className, children }) {
  return <div className={cn('p-5', className)}>{children}</div>;
}

export function CardFooter({ className, children }) {
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-3 border-t border-border px-5 py-3',
        className
      )}
    >
      {children}
    </div>
  );
}
