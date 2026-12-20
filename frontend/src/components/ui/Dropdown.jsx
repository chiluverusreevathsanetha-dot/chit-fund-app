import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
  const [coords, setCoords] = useState({ top: 0, left: 0, openUp: false });
  const containerRef = useRef(null);
  const menuRef = useRef(null);

  const updatePosition = useCallback(() => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const estimatedMenuHeight = menuRef.current?.offsetHeight || 180;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < estimatedMenuHeight + 12 && rect.top > estimatedMenuHeight + 12;

    const top = openUp ? rect.top - estimatedMenuHeight - 6 : rect.bottom + 6;
    const menuWidth = menuRef.current?.offsetWidth || 208;
    const rawLeft = align === 'left' ? rect.left : rect.right - menuWidth;
    const clampedLeft = Math.max(
      8,
      Math.min(rawLeft, window.innerWidth - menuWidth - 8)
    );

    setCoords({ top, left: clampedLeft, openUp });
  }, [align]);

  useEffect(() => {
    if (!open) return undefined;

    updatePosition();
    const rafId = window.requestAnimationFrame(updatePosition);

    function handleClickOutside(event) {
      const clickedTrigger = containerRef.current?.contains(event.target);
      const clickedMenu = menuRef.current?.contains(event.target);
      if (!clickedTrigger && !clickedMenu) {
        setOpen(false);
      }
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }

    function handleReposition() {
      updatePosition();
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleReposition, true);
    window.addEventListener('resize', handleReposition);
    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleReposition, true);
      window.removeEventListener('resize', handleReposition);
    };
  }, [open, updatePosition]);

  function handleTriggerClick(event) {
    event.stopPropagation();
    setOpen((prev) => !prev);
  }

  return (
    <div ref={containerRef} className={cn('relative inline-flex', className)}>
      <div onClick={handleTriggerClick}>
        {typeof trigger === 'function' ? trigger({ open }) : trigger}
      </div>

      {open
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              style={{ top: `${coords.top}px`, left: `${coords.left}px` }}
              onClick={(e) => e.stopPropagation()}
              className={cn(
                'fixed z-[70] rounded-control border border-border bg-surface py-1.5 shadow-floating',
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
                              item.variant === 'danger'
                                ? 'text-status-danger'
                                : 'text-ink-secondary'
                            )}
                            strokeWidth={1.5}
                          />
                        ) : null}
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
