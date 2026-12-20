import { useEffect, useMemo, useState } from 'react';
import { Info } from 'lucide-react';
import { Button, Modal, Select, useToast } from '../ui';
import { formatCurrency, formatDate } from '../../utils/formatters';

const CHANNELS = [
  { value: 'SMS', label: 'SMS (MSG91 — Mock queue)' },
  { value: 'WhatsApp', label: 'WhatsApp Business (Mock queue)' },
];

export function SendReminderModal({
  open,
  onClose,
  openSchedules = [],
  initialScheduleId = '',
  onQueueReminder,
}) {
  const { addToast } = useToast();
  const [scheduleId, setScheduleId] = useState('');
  const [channel, setChannel] = useState('SMS');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const selectedSchedule = useMemo(
    () => openSchedules.find((s) => s.id === scheduleId) || null,
    [openSchedules, scheduleId]
  );

  useEffect(() => {
    if (!open) return;
    const defaultId = initialScheduleId || openSchedules[0]?.id || '';
    const found = openSchedules.find((s) => s.id === defaultId) || null;
    setScheduleId(defaultId);
    setChannel('SMS');
    setError('');
    if (found) {
      setMessage(
        `Reminder: ${found.groupName} Cycle ${found.cycleNumber} installment balance of ${formatCurrency(
          found.remainingAmount
        )} is due by ${formatDate(found.dueDate)}.`
      );
    } else {
      setMessage('');
    }
  }, [open, initialScheduleId, openSchedules]);

  function handleScheduleChange(nextId) {
    setScheduleId(nextId);
    const found = openSchedules.find((s) => s.id === nextId);
    if (found) {
      setMessage(
        `Reminder: ${found.groupName} Cycle ${found.cycleNumber} installment balance of ${formatCurrency(
          found.remainingAmount
        )} is due by ${formatDate(found.dueDate)}.`
      );
    }
    setError('');
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (!selectedSchedule) {
      setError('Select a member installment to queue a reminder.');
      return;
    }
    if (!message.trim()) {
      setError('Message content cannot be empty.');
      return;
    }

    onQueueReminder({
      scheduleId: selectedSchedule.id,
      channel,
      message,
    });

    addToast({
      title: `Simulated ${channel} reminder queued`,
      description: `Logged in local mock queue for ${selectedSchedule.memberName}. No live message was dispatched.`,
      variant: 'info',
    });
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Queue payment reminder"
      description="Prepare a due-date or overdue reminder for an open installment."
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="send-reminder-form"
            disabled={openSchedules.length === 0}
          >
            Log reminder in mock queue
          </Button>
        </>
      }
    >
      <div className="mb-4 flex items-start gap-2.5 rounded-control border border-[#D3E0FA] bg-brand-subtle px-3.5 py-2.5 text-xs text-[#2452BF]">
        <Info className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
        <p className="leading-4">
          Phase 2 runs in mock mode. Submitting records a simulated notification entry in the
          activity and notification logs without sending real SMS or WhatsApp messages.
        </p>
      </div>

      {openSchedules.length === 0 ? (
        <p className="text-sm text-ink-secondary">No open dues require reminders right now.</p>
      ) : (
        <form id="send-reminder-form" onSubmit={handleSubmit} className="space-y-4">
          {error ? (
            <div className="rounded-control border border-[#F6D0D0] bg-status-danger-bg px-3 py-2 text-xs font-medium text-[#B33939]">
              {error}
            </div>
          ) : null}

          <Select
            label="Recipient & installment"
            required
            value={scheduleId}
            onChange={(e) => handleScheduleChange(e.target.value)}
            options={openSchedules.map((sch) => ({
              value: sch.id,
              label: `${sch.memberName} (${sch.memberPhone}) — ${formatCurrency(
                sch.remainingAmount
              )}`,
            }))}
          />

          <Select
            label="Channel"
            required
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
            options={CHANNELS}
          />

          <div className="flex flex-col gap-1.5">
            <label htmlFor="reminder-message" className="text-[13px] font-medium text-ink-primary">
              Message preview
            </label>
            <textarea
              id="reminder-message"
              rows={3}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                setError('');
              }}
              className="w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-ink-primary focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
          </div>
        </form>
      )}
    </Modal>
  );
}
