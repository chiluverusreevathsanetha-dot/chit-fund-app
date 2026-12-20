import { useEffect, useRef, useState } from 'react';
import { cn } from '../../utils/formatters';

export function Dropdown({
  trigger,
  items = [],
  align = 'right',
  widthClass = 'w-52',
  className,
  children,
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;

    function handleClickOutside(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  function handleTriggerClick(event) {
    event.stopPropagation();
    setOpen((prev) => !prev);
  }

  return (
    <div ref={containerRef} className={cn('relative inline-flex', className)}>
      <div onClick={handleTriggerClick}>
        {typeof trigger === 'function' ? trigger({ open }) : trigger}
      </div>

      {open ? (
        <div
          role="menu"
          onClick={(e) => e.stopPropagation()}
          className={cn(
            'absolute top-full z-40 mt-1.5 rounded-control border border-border bg-surface py-1.5 shadow-floating',
            align === 'left' ? 'left-0' : 'right-0',
            widthClass
          )}
        >
          {children
            ? children({ close: () => setOpen(false) })
            : items.map((item, idx) => {
                if (item.type === 'divider') {
                  return <div key={`divider-${idx}`} className="my-1 border-t border-border" />;
                }

                const Icon = item.icon;
                return (
                  <button
                    key={item.key || item.label}
                    type="button"
                    role="menuitem"
                    disabled={item.disabled}
                    onClick={() => {
                      setOpen(false);
                      item.onClick?.();
                    }}
                    className={cn(
                      'flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] font-medium transition-colors duration-150 focus:outline-none focus-visible:bg-raised disabled:cursor-not-allowed disabled:opacity-50',
                      item.variant === 'danger'
                        ? 'text-status-danger hover:bg-status-danger-bg'
                        : 'text-ink-primary hover:bg-[#F5F7FA]'
                    )}
                  >
                    {Icon ? (
                      <Icon
                        className={cn(
                          'h-4 w-4 shrink-0',
                          item.variant === 'danger' ? 'text-status-danger' : 'text-ink-secondary'
                        )}
                        strokeWidth={1.5}
                      />
                    ) : null}
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
        </div>
      ) : null}
    </div>
  );
}
