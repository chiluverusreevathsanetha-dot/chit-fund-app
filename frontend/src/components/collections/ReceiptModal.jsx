import { Printer } from 'lucide-react';
import { Button, Modal, StatusBadge } from '../ui';
import { useDashboardData } from '../../data/DashboardContext';
import { formatCurrency, formatDate } from '../../utils/formatters';

export function ReceiptModal({
  open,
  onClose,
  transaction,
  allocations = [],
  obligations = [],
  isReversed = false,
}) {
  const { settings } = useDashboardData();
  if (!transaction) return null;

  const org = settings?.organization || {};
  const receiptCfg = settings?.receipt || {};

  const linkedAllocations = allocations.filter(
    (a) => a.transactionId === transaction.id && a.allocationType !== 'reversal'
  );

  const obligationMap = new Map(obligations.map((o) => [o.id, o]));

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Payment receipt · ${transaction.receiptNumber}`}
      description="Printable receipt generated from local ledger allocations"
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button variant="primary" leftIcon={Printer} onClick={() => window.print()}>
            Print / Save PDF
          </Button>
        </>
      }
    >
      <div
        id="printable-receipt-sheet"
        className="space-y-5 rounded-card border border-border bg-surface p-6 text-sm"
      >
        {/* Receipt Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
          <div>
            <p className="text-base font-semibold text-ink-primary">
              {org.organizationName || 'ChitManager'}
            </p>
            <p className="text-xs text-ink-secondary">Official Payment Receipt</p>
            {receiptCfg.showOrgAddressOnReceipt && org.address ? (
              <p className="mt-1 text-[11px] text-ink-secondary">
                {org.address}
                {org.contactPhone ? ` · ${org.contactPhone}` : ''}
              </p>
            ) : null}
          </div>
          <div className="text-right">
            <p className="font-mono text-sm font-semibold text-ink-primary">
              {transaction.receiptNumber}
            </p>
            <div className="mt-1 flex justify-end gap-2">
              <StatusBadge status={isReversed ? 'reversed' : transaction.status} />
            </div>
          </div>
        </div>

        {/* Member & Payment Metadata */}
        <div className="grid grid-cols-1 gap-4 rounded-control border border-border bg-canvas p-4 sm:grid-cols-2">
          <div className="space-y-1 text-xs">
            <p className="text-ink-secondary">Received from</p>
            <p className="text-sm font-semibold text-ink-primary">{transaction.memberName}</p>
            <p className="font-mono text-ink-secondary">{transaction.memberId}</p>
          </div>
          <div className="space-y-1 text-xs sm:text-right">
            <p className="text-ink-secondary">Amount received</p>
            <p className="text-xl font-semibold text-ink-primary tabular-nums">
              {formatCurrency(transaction.amount)}
            </p>
            <p className="text-ink-secondary">
              Date: {formatDate(transaction.paymentDate || transaction.receivedAt)}
            </p>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
          <div>
            <dt className="text-ink-secondary">Payment method</dt>
            <dd className="mt-0.5 font-medium text-ink-primary">{transaction.paymentMethod}</dd>
          </div>
          <div>
            <dt className="text-ink-secondary">Reference</dt>
            <dd className="mt-0.5 font-mono font-medium text-ink-primary">
              {transaction.referenceNumber}
            </dd>
          </div>
          <div>
            <dt className="text-ink-secondary">Transaction ID</dt>
            <dd className="mt-0.5 font-mono text-ink-primary">{transaction.id}</dd>
          </div>
          <div>
            <dt className="text-ink-secondary">Recorded by</dt>
            <dd className="mt-0.5 text-ink-primary">
              {transaction.recordedBy || 'Organizer Admin'}
            </dd>
          </div>
        </dl>

        {/* Allocated Obligations */}
        <div>
          <p className="text-xs font-semibold text-ink-secondary">Allocated obligations</p>
          <div className="mt-2 overflow-x-auto rounded-control border border-border">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border bg-[#FAFBFD] text-ink-secondary">
                  <th className="px-3 py-2 font-medium">Obligation</th>
                  <th className="px-3 py-2 font-medium">Group / Cycle</th>
                  <th className="px-3 py-2 font-medium text-right">Allocated</th>
                  <th className="px-3 py-2 font-medium text-right">Remaining balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {linkedAllocations.map((alc) => {
                  const ob = obligationMap.get(alc.obligationId || alc.scheduleId);
                  return (
                    <tr key={alc.id}>
                      <td className="px-3 py-2.5">
                        <p className="font-mono font-medium text-ink-primary">
                          {alc.obligationId || alc.scheduleId}
                        </p>
                        <p className="text-[11px] text-ink-secondary">
                          {alc.obligationType === 'initial_payment'
                            ? 'Initial payment'
                            : 'Monthly installment'}
                        </p>
                      </td>
                      <td className="px-3 py-2.5 text-ink-primary">
                        {alc.groupName}
                        {alc.cycleNumber ? ` · Cycle ${alc.cycleNumber}` : ''}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-ink-primary tabular-nums">
                        {formatCurrency(alc.allocatedAmount)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {ob ? (
                          <span
                            className={
                              ob.remainingBalance > 0
                                ? 'font-medium text-[#8F6210]'
                                : 'font-medium text-[#116B49]'
                            }
                          >
                            {ob.remainingBalance > 0
                              ? `${formatCurrency(ob.remainingBalance)} (Partial)`
                              : '₹0 (Settled)'}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {transaction.notes ? (
          <p className="rounded-control border border-border bg-canvas px-3 py-2 text-xs text-ink-secondary">
            Note: {transaction.notes}
          </p>
        ) : null}

        <div className="border-t border-border pt-3 text-[11px] text-ink-secondary">
          <p>
            {receiptCfg.footerText ||
              'Thank you for your timely contribution.'}
          </p>
          <p className="mt-1">
            Recorded in local ledger. Automated SMS and WhatsApp receipt dispatch is inactive in
            this preview.
          </p>
        </div>
      </div>
    </Modal>
  );
}
