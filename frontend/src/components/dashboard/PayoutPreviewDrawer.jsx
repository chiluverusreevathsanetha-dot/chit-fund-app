import { useNavigate } from 'react-router-dom';
import { APP_ROUTES } from '../../constants/routes';
import { Button, Drawer, StatusBadge } from '../ui';
import { formatCurrency, formatDate } from '../../utils/formatters';

export function PayoutPreviewDrawer({ open, onClose, payouts = [] }) {
  const navigate = useNavigate();

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Pending payouts"
      subtitle="Winner selection does not mark funds disbursed until payout confirmation is recorded."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              onClose();
              navigate(APP_ROUTES.PAYOUTS);
            }}
          >
            Open Payouts section
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {payouts.map((payout) => (
          <div
            key={payout.id}
            className="rounded-card border border-border bg-surface p-4 shadow-card"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-ink-primary">{payout.recipientName}</p>
                <p className="mt-0.5 text-xs text-ink-secondary">
                  {payout.groupName} · Cycle {payout.cycleNumber}
                </p>
              </div>
              <StatusBadge status={payout.status} />
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-border pt-3 text-xs">
              <span className="text-ink-secondary">Scheduled release: {formatDate(payout.dueDate)}</span>
              <span className="text-sm font-semibold text-ink-primary tabular-nums">
                {formatCurrency(payout.amount)}
              </span>
            </div>
          </div>
        ))}
      </div>
    </Drawer>
  );
}
