import { useEffect } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../utils/formatters';

const WIDTH_CLASSES = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-xl',
};

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  width = 'md',
  footer,
  children,
  className,
}) {
  useEffect(() => {
    if (!open) return undefined;

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        onClose?.();
      }
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? 'drawer-title' : undefined}
    >
      <div
        className="fixed inset-0 bg-[#0F172A]/60 transition-opacity duration-200"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        className={cn(
          'relative z-10 flex h-full w-full flex-col border-l border-border bg-surface shadow-floating',
          WIDTH_CLASSES[width] || WIDTH_CLASSES.md,
          className
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border px-6 py-4">
          <div className="min-w-0">
            {title ? (
              <h2 id="drawer-title" className="text-base font-semibold leading-6 text-ink-primary">
                {title}
              </h2>
            ) : null}
            {subtitle ? (
              <p className="mt-0.5 text-[13px] leading-5 text-ink-secondary">{subtitle}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-ink-secondary transition-colors duration-150 hover:bg-raised hover:text-ink-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>

        {footer ? (
          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-border bg-[#FAFBFD] px-6 py-3.5">
            {footer}
          </div>
        ) : null}
      </aside>
    </div>
  );
}
