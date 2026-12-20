import { Inbox } from 'lucide-react';
import { cn } from '../../utils/formatters';

export function EmptyState({
  icon: Icon = Inbox,
  title = 'Nothing to display',
  description = 'There are no items matching this view right now.',
  action,
  className,
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-card border border-dashed border-border bg-[#FAFBFD] px-6 py-10 text-center',
        className
      )}
    >
      <div className="flex h-10 w-10 items-center justify-center rounded-control border border-border bg-surface text-ink-secondary">
        <Icon className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
      </div>
      <h3 className="mt-3 text-sm font-semibold text-ink-primary">{title}</h3>
      <p className="mt-1 max-w-sm text-[13px] leading-5 text-ink-secondary">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
