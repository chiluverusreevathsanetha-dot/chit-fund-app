import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X, AlertTriangle } from 'lucide-react';
import { cn } from '../../utils/formatters';

const ToastContext = createContext(null);

const TOAST_STYLES = {
  success: {
    border: 'border-l-4 border-l-status-success',
    icon: CheckCircle2,
    iconColor: 'text-status-success',
  },
  warning: {
    border: 'border-l-4 border-l-status-warning',
    icon: AlertTriangle,
    iconColor: 'text-status-warning',
  },
  danger: {
    border: 'border-l-4 border-l-status-danger',
    icon: AlertCircle,
    iconColor: 'text-status-danger',
  },
  info: {
    border: 'border-l-4 border-l-brand',
    icon: Info,
    iconColor: 'text-brand',
  },
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const addToast = useCallback(
    ({ title, description, variant = 'info', duration = 4500 }) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, title, description, variant }]);

      if (duration > 0) {
        window.setTimeout(() => {
          dismissToast(id);
        }, duration);
      }

      return id;
    },
    [dismissToast]
  );

  const value = useMemo(
    () => ({
      addToast,
      dismissToast,
    }),
    [addToast, dismissToast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-label="Notifications"
        className="pointer-events-none fixed bottom-4 right-4 z-[80] flex w-full max-w-sm flex-col gap-2.5 px-4 sm:px-0"
      >
        {toasts.map((toast) => {
          const style = TOAST_STYLES[toast.variant] || TOAST_STYLES.info;
          const Icon = style.icon;
          return (
            <div
              key={toast.id}
              role="status"
              className={cn(
                'pointer-events-auto flex items-start gap-3 rounded-control border border-border bg-surface p-3.5 shadow-floating',
                style.border
              )}
            >
              <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', style.iconColor)} strokeWidth={1.75} />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold leading-5 text-ink-primary">{toast.title}</p>
                {toast.description ? (
                  <p className="mt-0.5 text-xs leading-4 text-ink-secondary">{toast.description}</p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-control text-ink-secondary transition-colors hover:bg-raised hover:text-ink-primary"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}
