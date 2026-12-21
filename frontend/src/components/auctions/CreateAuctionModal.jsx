import { useEffect, useMemo, useState } from 'react';
import { Button, Input, Modal, Select, useToast } from '../ui';
import { formatCurrency } from '../../utils/formatters';

const DRAFT_STATUS_OPTIONS = [
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'open', label: 'Open for bidding' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'cancelled', label: 'Cancelled' },
];

export function CreateAuctionModal({
  open,
  onClose,
  auction = null,
  auctionGroups = [],
  existingAuctions = [],
  onCreate,
  onUpdateDraft,
}) {
  const { addToast } = useToast();
  const isEditing = Boolean(auction);

  const [groupId, setGroupId] = useState('');
  const [cycleNumber, setCycleNumber] = useState('1');
  const [auctionDate, setAuctionDate] = useState('2027-01-10');
  const [status, setStatus] = useState('open');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (auction) {
      setGroupId(auction.groupId);
      setCycleNumber(String(auction.cycleNumber));
      setAuctionDate(auction.auctionDate || '2027-01-10');
      setStatus(auction.status || 'open');
      setNotes(auction.notes || '');
    } else {
      const firstGroup = auctionGroups[0] || null;
      const defaultCycle = firstGroup
        ? Math.min(firstGroup.totalCycles, (firstGroup.currentCycle || 1) + 1)
        : 1;
      setGroupId(firstGroup?.id || '');
      setCycleNumber(String(defaultCycle));
      setAuctionDate('2027-01-10');
      setStatus('open');
      setNotes('');
    }
    setError('');
  }, [open, auction, auctionGroups]);

  const selectedGroup = useMemo(
    () => auctionGroups.find((g) => g.id === groupId) || null,
    [auctionGroups, groupId]
  );

  function handleGroupChange(nextId) {
    setGroupId(nextId);
    const grp = auctionGroups.find((g) => g.id === nextId);
    if (grp) {
      const usedCycles = new Set(
        existingAuctions
          .filter((a) => a.groupId === nextId && a.status !== 'cancelled')
          .map((a) => Number(a.cycleNumber))
      );
      let candidate = grp.currentCycle || 1;
      while (usedCycles.has(candidate) && candidate < grp.totalCycles) {
        candidate += 1;
      }
      setCycleNumber(String(candidate));
    }
    setError('');
  }

  function handleSubmit(event) {
    event.preventDefault();
    setError('');

    try {
      if (isEditing) {
        const updated = onUpdateDraft(auction.id, {
          auctionDate,
          status,
          notes,
        });
        addToast({
          title: `Auction updated (${updated.id})`,
          description: `${updated.groupName} · Cycle ${updated.cycleNumber} (${updated.status})`,
          variant: 'success',
        });
      } else {
        const created = onCreate({
          groupId,
          cycleNumber: Number(cycleNumber),
          auctionDate,
          notes,
        });
        addToast({
          title: `Auction cycle created (${created.id})`,
          description: `${created.groupName} · Cycle ${created.cycleNumber} scheduled for ${created.auctionDate}`,
          variant: 'success',
        });
      }
      onClose();
    } catch (err) {
      setError(err.message || 'Unable to save auction cycle.');
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? `Edit draft auction · ${auction.id}` : 'Create auction cycle'}
      description={
        isEditing
          ? 'Update date, status, or notes prior to auction finalization.'
          : 'Schedule or open a monthly auction cycle for an Auction Chit group.'
      }
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="auction-draft-form" disabled={!selectedGroup}>
            {isEditing ? 'Save draft changes' : 'Create auction cycle'}
          </Button>
        </>
      }
    >
      {auctionGroups.length === 0 ? (
        <p className="text-sm text-ink-secondary">
          No Auction Chit groups exist yet. Create an Auction Chit group first.
        </p>
      ) : (
        <form id="auction-draft-form" onSubmit={handleSubmit} className="space-y-4">
          {error ? (
            <div className="rounded-control border border-[#F6D0D0] bg-status-danger-bg px-3 py-2 text-xs font-medium text-[#B33939]">
              {error}
            </div>
          ) : null}

          <Select
            label="Auction Chit group"
            required
            disabled={isEditing}
            value={groupId}
            onChange={(e) => handleGroupChange(e.target.value)}
            options={auctionGroups.map((g) => ({
              value: g.id,
              label: `${g.name} (${formatCurrency(g.chitAmount)} · ${g.totalCycles} cycles)`,
            }))}
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Cycle number"
              required
              disabled={isEditing}
              type="number"
              min="1"
              max={selectedGroup?.totalCycles || 100}
              value={cycleNumber}
              onChange={(e) => {
                setCycleNumber(e.target.value);
                setError('');
              }}
              className="tabular-nums"
            />

            <Input
              label="Auction date"
              required
              type="date"
              value={auctionDate}
              onChange={(e) => {
                setAuctionDate(e.target.value);
                setError('');
              }}
            />
          </div>

          {isEditing ? (
            <Select
              label="Draft status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              options={DRAFT_STATUS_OPTIONS}
            />
          ) : null}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="auction-notes" className="text-[13px] font-medium text-ink-primary">
              Notes (optional)
            </label>
            <textarea
              id="auction-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Venue, time slot, or bidding instructions"
              className="w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
          </div>
        </form>
      )}
    </Modal>
  );
}
