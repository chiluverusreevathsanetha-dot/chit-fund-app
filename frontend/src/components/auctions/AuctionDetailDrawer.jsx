import { useNavigate } from 'react-router-dom';
import { APP_ROUTES } from '../../constants/routes';
import { Button, Drawer, StatusBadge } from '../ui';
import { formatCurrency, formatDate } from '../../utils/formatters';

export function AuctionDetailDrawer({
  open,
  onClose,
  auction,
  dividend,
  payout,
  onConduct,
  onEditDraft,
  onCorrect,
}) {
  const navigate = useNavigate();
  if (!auction) return null;

  const snap = auction.calculationSnapshot;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={`${auction.id} · ${auction.groupName}`}
      subtitle={`Cycle ${auction.cycleNumber} · Auction date ${formatDate(auction.auctionDate)}`}
      width="lg"
      footer={
        <>
          {auction.status !== 'completed' && auction.status !== 'cancelled' ? (
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  onClose();
                  onEditDraft?.(auction);
                }}
              >
                Edit draft
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  onClose();
                  onConduct?.(auction);
                }}
              >
                Conduct auction
              </Button>
            </>
          ) : auction.status === 'completed' ? (
            <Button
              variant="secondary"
              onClick={() => {
                onClose();
                onCorrect?.(auction);
              }}
            >
              Traceable correction
            </Button>
          ) : null}
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="flex items-center justify-between rounded-card border border-border bg-canvas p-4">
          <div>
            <p className="text-xs text-ink-secondary">Total chit amount</p>
            <p className="mt-0.5 text-xl font-semibold text-ink-primary tabular-nums">
              {formatCurrency(auction.chitAmount)}
            </p>
          </div>
          <StatusBadge status={auction.status} />
        </div>

        <dl className="divide-y divide-border rounded-card border border-border bg-surface text-sm">
          <div className="flex justify-between px-4 py-2.5">
            <dt className="text-ink-secondary">Winner</dt>
            <dd className="font-medium text-ink-primary">{auction.winnerName || 'Pending'}</dd>
          </div>
          <div className="flex justify-between px-4 py-2.5">
            <dt className="text-ink-secondary">Winning bid discount</dt>
            <dd className="font-semibold text-ink-primary tabular-nums">
              {auction.winningBidDiscount ? formatCurrency(auction.winningBidDiscount) : '—'}
            </dd>
          </div>
          <div className="flex justify-between px-4 py-2.5">
            <dt className="text-ink-secondary">Organizer commission</dt>
            <dd className="text-ink-primary tabular-nums">
              {auction.commissionAmount ? formatCurrency(auction.commissionAmount) : '—'}
            </dd>
          </div>
          <div className="flex justify-between px-4 py-2.5">
            <dt className="text-ink-secondary">Net dividend pool</dt>
            <dd className="font-semibold text-brand tabular-nums">
              {auction.dividendPool ? formatCurrency(auction.dividendPool) : '—'}
            </dd>
          </div>
        </dl>

        {snap ? (
          <div className="rounded-card border border-border bg-canvas p-4 text-xs">
            <p className="font-semibold text-ink-primary">Saved calculation breakdown</p>
            <dl className="mt-2.5 space-y-1.5">
              <div className="flex justify-between">
                <dt className="text-ink-secondary">Distribution rule</dt>
                <dd className="text-ink-primary">
                  {snap.inputs.dividendDistributionRule.replace(/_/g, ' ')} ({snap.inputs.recipientCount}{' '}
                  members)
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-secondary">Dividend per member</dt>
                <dd className="font-semibold text-[#116B49] tabular-nums">
                  {formatCurrency(snap.outputs.dividendPerMember)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-secondary">Rounding & remainder</dt>
                <dd className="text-ink-primary tabular-nums">
                  {snap.inputs.roundingRule.replace(/_/g, ' ')} · Remainder{' '}
                  {formatCurrency(snap.outputs.unallocatedRemainder)}
                </dd>
              </div>
              <div className="flex justify-between border-t border-border pt-1.5">
                <dt className="text-ink-secondary">Net payable to winner</dt>
                <dd className="font-semibold text-ink-primary tabular-nums">
                  {formatCurrency(snap.outputs.netPayableAmount)}
                </dd>
              </div>
            </dl>
          </div>
        ) : null}

        {/* Linked Dividend & Payout */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-card border border-border bg-surface p-3.5 text-xs">
            <p className="text-ink-secondary">Linked dividend</p>
            {dividend ? (
              <>
                <div className="mt-1 flex items-center justify-between">
                  <span className="font-mono font-semibold text-ink-primary">{dividend.id}</span>
                  <StatusBadge status={dividend.allocationStatus} />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate(APP_ROUTES.DIVIDENDS);
                  }}
                  className="mt-2 font-medium text-brand hover:underline"
                >
                  Open Dividends page
                </button>
              </>
            ) : (
              <p className="mt-1 text-ink-secondary">Not generated yet</p>
            )}
          </div>

          <div className="rounded-card border border-border bg-surface p-3.5 text-xs">
            <p className="text-ink-secondary">Linked payout</p>
            {payout ? (
              <>
                <div className="mt-1 flex items-center justify-between">
                  <span className="font-mono font-semibold text-ink-primary">{payout.id}</span>
                  <StatusBadge status={payout.status} />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate(APP_ROUTES.PAYOUTS);
                  }}
                  className="mt-2 font-medium text-brand hover:underline"
                >
                  Open Payouts page
                </button>
              </>
            ) : (
              <p className="mt-1 text-ink-secondary">Not generated yet</p>
            )}
          </div>
        </div>

        {(auction.correctionHistory || []).length > 0 ? (
          <div>
            <h3 className="text-xs font-semibold text-ink-secondary">
              Traceable correction history ({auction.correctionHistory.length})
            </h3>
            <ul className="mt-2 space-y-2">
              {auction.correctionHistory.map((corr) => (
                <li
                  key={corr.id}
                  className="rounded-control border border-[#F3DFB5] bg-status-warning-bg px-3.5 py-2.5 text-xs text-[#8F6210]"
                >
                  <p className="font-semibold">
                    Discount {formatCurrency(corr.previousDiscount)} →{' '}
                    {formatCurrency(corr.nextDiscount)}
                  </p>
                  <p className="mt-0.5">Reason: {corr.reason}</p>
                  <p className="mt-0.5 text-[11px]">
                    {corr.correctedBy} · {formatDate(corr.correctedAt)}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </Drawer>
  );
}
