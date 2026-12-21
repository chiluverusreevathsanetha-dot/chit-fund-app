import { useEffect, useMemo, useState } from 'react';
import { Info } from 'lucide-react';
import { Button, Input, Modal, Select, useToast } from '../ui';
import { formatCurrency } from '../../utils/formatters';

export function FriendshipRecipientModal({
  open,
  onClose,
  existingRecord = null, // when set -> authorized change mode
  friendshipGroups = [],
  members = [],
  enrollments = [],
  existingRecipients = [],
  onAssign,
  onChangeRecipient,
}) {
  const { addToast } = useToast();
  const isChangeMode = Boolean(existingRecord);

  const [groupId, setGroupId] = useState('');
  const [cycleNumber, setCycleNumber] = useState('1');
  const [memberId, setMemberId] = useState('');
  const [scheduledDate, setScheduledDate] = useState('2026-12-22');
  const [notes, setNotes] = useState('');
  const [reason, setReason] = useState('');
  const [autoGeneratePayout, setAutoGeneratePayout] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setReason('');
    setAutoGeneratePayout(true);

    if (existingRecord) {
      setGroupId(existingRecord.groupId);
      setCycleNumber(String(existingRecord.cycleNumber));
      setMemberId('');
      setScheduledDate(existingRecord.scheduledDate);
      setNotes(existingRecord.notes || '');
    } else {
      const firstGrp = friendshipGroups[0] || null;
      const nextGroupId = firstGrp?.id || '';
      setGroupId(nextGroupId);
      const usedCycles = new Set(
        existingRecipients.filter((r) => r.groupId === nextGroupId).map((r) => Number(r.cycleNumber))
      );
      let c = firstGrp?.currentCycle || 1;
      while (usedCycles.has(c) && c < (firstGrp?.totalCycles || 10)) c += 1;
      setCycleNumber(String(c));
      setMemberId('');
      setScheduledDate('2026-12-28');
      setNotes('');
    }
  }, [open, existingRecord, friendshipGroups, existingRecipients]);

  const selectedGroup = useMemo(
    () => friendshipGroups.find((g) => g.id === groupId) || null,
    [friendshipGroups, groupId]
  );

  const enrolledOptions = useMemo(() => {
    if (!selectedGroup) return [];
    const enrolledIds = new Set(
      enrollments
        .filter((e) => e.groupId === selectedGroup.id && e.status === 'active')
        .map((e) => e.memberId)
    );
    const priorRecipientIds = new Map(
      existingRecipients
        .filter((r) => r.groupId === selectedGroup.id && r.id !== existingRecord?.id)
        .map((r) => [r.recipientId, r.cycleNumber])
    );

    return members
      .filter((m) => enrolledIds.has(m.id) && m.status === 'active')
      .map((m) => {
        const priorCycle = priorRecipientIds.get(m.id);
        return {
          value: m.id,
          disabled: Boolean(priorCycle),
          label: priorCycle
            ? `${m.fullName} (${m.id}) — Already received Cycle ${priorCycle}`
            : `${m.fullName} (${m.id})`,
        };
      });
  }, [enrollments, existingRecord, existingRecipients, members, selectedGroup]);

  function handleSubmit(event) {
    event.preventDefault();
    setError('');

    try {
      if (isChangeMode) {
        const updated = onChangeRecipient({
          recipientRecordId: existingRecord.id,
          newMemberId: memberId,
          reason,
        });
        addToast({
          title: `Recipient changed (${updated.id})`,
          description: `${updated.groupName} Cycle ${updated.cycleNumber} assigned to ${updated.recipientName}.`,
          variant: 'warning',
        });
      } else {
        const created = onAssign({
          groupId,
          cycleNumber: Number(cycleNumber),
          memberId,
          scheduledDate,
          notes,
          autoGeneratePayout,
        });
        addToast({
          title: `Friendship recipient designated (${created.id})`,
          description: `${created.recipientName} assigned to ${created.groupName} Cycle ${created.cycleNumber}.`,
          variant: 'success',
        });
      }
      onClose();
    } catch (err) {
      setError(err.message || 'Unable to save recipient assignment.');
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        isChangeMode
          ? `Authorized recipient change · ${existingRecord.id}`
          : 'Designate Friendship Chit recipient'
      }
      description={
        isChangeMode
          ? `${existingRecord.groupName} · Cycle ${existingRecord.cycleNumber} (Current: ${existingRecord.recipientName})`
          : 'Assign a fixed-contribution cycle recipient without auction bidding.'
      }
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="friendship-recipient-form" disabled={!selectedGroup}>
            {isChangeMode ? 'Record authorized change' : 'Confirm recipient'}
          </Button>
        </>
      }
    >
      {friendshipGroups.length === 0 ? (
        <p className="text-sm text-ink-secondary">
          No Friendship Chit groups exist. Create a Friendship Chit group first.
        </p>
      ) : (
        <form id="friendship-recipient-form" onSubmit={handleSubmit} className="space-y-4">
          {error ? (
            <div className="rounded-control border border-[#F6D0D0] bg-status-danger-bg px-3 py-2 text-xs font-medium text-[#B33939]">
              {error}
            </div>
          ) : null}

          <Select
            label="Friendship Chit group"
            required
            disabled={isChangeMode}
            value={groupId}
            onChange={(e) => {
              setGroupId(e.target.value);
              setMemberId('');
              setError('');
            }}
            options={friendshipGroups.map((g) => ({
              value: g.id,
              label: `${g.name} (${formatCurrency(g.chitAmount)} pot · Rule: ${String(
                g.rules?.recipientSelectionRule || 'rotation'
              ).replace(/_/g, ' ')})`,
            }))}
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Cycle number"
              required
              disabled={isChangeMode}
              type="number"
              min="1"
              max={selectedGroup?.totalCycles || 100}
              value={cycleNumber}
              onChange={(e) => setCycleNumber(e.target.value)}
              className="tabular-nums"
            />
            <Input
              label="Scheduled pot date"
              required
              disabled={isChangeMode}
              type="date"
              value={scheduledDate}
              onChange={(e) => setScheduledDate(e.target.value)}
            />
          </div>

          <Select
            label={isChangeMode ? 'Replacement recipient' : 'Designated recipient'}
            required
            value={memberId}
            onChange={(e) => {
              setMemberId(e.target.value);
              setError('');
            }}
            placeholder="Select eligible group member..."
            options={enrolledOptions}
          />

          {isChangeMode ? (
            <Input
              label="Authorization reason"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why the designated recipient is being updated"
            />
          ) : (
            <>
              <Input
                label="Assignment notes (optional)"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Rotation order or mutual agreement note"
              />
              <label className="flex items-center gap-2 text-xs text-ink-primary">
                <input
                  type="checkbox"
                  checked={autoGeneratePayout}
                  onChange={(e) => setAutoGeneratePayout(e.target.checked)}
                  className="h-4 w-4 rounded border-border text-brand focus:ring-brand"
                />
                Generate Pending payout record ({formatCurrency(selectedGroup?.chitAmount || 0)})
              </label>
            </>
          )}

          <div className="flex items-start gap-2 rounded-control border border-border bg-canvas px-3 py-2 text-[11px] text-ink-secondary">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
            <span>
              Friendship Chits enforce zero bidding and prevent duplicate recipient assignments in
              the same cycle or repeat assignments within the group.
            </span>
          </div>
        </form>
      )}
    </Modal>
  );
}
