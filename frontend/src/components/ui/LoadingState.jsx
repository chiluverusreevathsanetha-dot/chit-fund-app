import { Loader2 } from 'lucide-react';
import { cn } from '../../utils/formatters';

export function Skeleton({ className }) {
  return <div className={cn('rounded-control bg-raised', className)} aria-hidden="true" />;
}

export function Spinner({ label = 'Loading', className }) {
  return (
    <div className={cn('inline-flex items-center gap-2 text-sm text-ink-secondary', className)}>
      <Loader2 className="h-4 w-4 animate-spin text-brand" strokeWidth={1.5} aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function CardSkeleton({ className }) {
  return (
    <div className={cn('rounded-card border border-border bg-surface p-5 shadow-card', className)}>
      <Skeleton className="h-4 w-28" />
      <Skeleton className="mt-3 h-7 w-36" />
      <Skeleton className="mt-3 h-3 w-32" />
    </div>
  );
}

export function TableSkeleton({ rows = 5, columns = 5 }) {
  return (
    <div className="w-full overflow-hidden rounded-card border border-border bg-surface">
      <div className="border-b border-border bg-[#FAFBFD] px-4 py-3">
        <div className="grid gap-4" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
          {Array.from({ length: columns }).map((_, idx) => (
            <Skeleton key={`head-${idx}`} className="h-3.5 w-20" />
          ))}
        </div>
      </div>
      <div className="divide-y divide-border">
        {Array.from({ length: rows }).map((_, rowIdx) => (
          <div
            key={`row-${rowIdx}`}
            className="grid gap-4 px-4 py-3.5"
            style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: columns }).map((__, colIdx) => (
              <Skeleton key={`cell-${rowIdx}-${colIdx}`} className="h-4 w-full max-w-[140px]" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
