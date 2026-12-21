/**
 * Pure domain engine for Phase 5 Simulated Notification Center.
 * Strictly separated from financial ledger logic.
 * All deliveries in Phase 5 are simulated (mock mode only).
 */

export const NOTIFICATION_CATEGORIES = [
  { value: 'upcoming_due', label: 'Upcoming installment reminder' },
  { value: 'overdue_due', label: 'Overdue installment reminder' },
  { value: 'payment_confirmation', label: 'Payment confirmation' },
  { value: 'auction_announcement', label: 'Auction announcement' },
  { value: 'auction_result', label: 'Auction result' },
  { value: 'dividend_notice', label: 'Dividend announcement' },
  { value: 'payout_update', label: 'Payout update' },
  { value: 'admin_notice', label: 'Administrative notice' },
];

export const NOTIFICATION_CHANNELS = ['SMS', 'WhatsApp'];

export const NOTIFICATION_STATUSES = [
  'queued',
  'processing',
  'sent_simulated',
  'delivered_simulated',
  'failed',
  'cancelled',
];

/**
 * Render a privacy-conscious message preview without exposing unnecessary sensitive details.
 */
export function renderNotificationTemplate({
  category,
  memberName,
  groupName,
  cycleNumber,
  dueDate,
  summaryLabel,
}) {
  const member = memberName || 'Member';
  const group = groupName || 'your chit group';
  const cycleText = cycleNumber ? `Cycle ${cycleNumber}` : 'current cycle';

  switch (category) {
    case 'upcoming_due':
      return `Hello ${member}, reminder for ${group} (${cycleText}): your installment is due on ${
        dueDate || 'the scheduled due date'
      }.`;
    case 'overdue_due':
      return `Hello ${member}, your ${group} (${cycleText}) installment is overdue${
        dueDate ? ` (was due ${dueDate})` : ''
      }. Please arrange settlement with the organizer.`;
    case 'payment_confirmation':
      return `Hello ${member}, your payment for ${group} (${cycleText}) has been recorded${
        summaryLabel ? ` (${summaryLabel})` : ''
      }.`;
    case 'auction_announcement':
      return `Hello ${member}, ${group} ${cycleText} auction is scheduled${
        dueDate ? ` on ${dueDate}` : ''
      }. Check eligibility with the organizer.`;
    case 'auction_result':
      return `Hello ${member}, ${group} ${cycleText} auction has concluded. Contact the organizer for your cycle statement.`;
    case 'dividend_notice':
      return `Hello ${member}, dividend allocation for ${group} ${cycleText} has been calculated and posted to your group cycle.`;
    case 'payout_update':
      return `Hello ${member}, there is a payout status update for ${group} (${cycleText})${
        summaryLabel ? `: ${summaryLabel}` : ''
      }.`;
    case 'admin_notice':
    default:
      return `Hello ${member}, administrative notice regarding ${group}: ${
        summaryLabel || 'please contact the organizer at your convenience.'
      }`;
  }
}

export function buildDedupeKey({ category, channel, memberId, groupId, contextKey = '' }) {
  return `${category}::${channel}::${memberId}::${groupId || 'ALL'}::${contextKey}`;
}

/**
 * Queue a simulated notification, preventing accidental duplicate active queue entries.
 */
export function queueSimulatedNotification({
  category,
  channel,
  member,
  group = null,
  contextKey = '',
  message,
  existingQueue = [],
  actor = 'Organizer Admin',
  nowIso = new Date().toISOString(),
}) {
  if (!NOTIFICATION_CATEGORIES.some((c) => c.value === category)) {
    throw new Error('Select a valid notification category.');
  }
  if (!NOTIFICATION_CHANNELS.includes(channel)) {
    throw new Error('Select SMS or WhatsApp channel.');
  }
  if (!member || !member.id || !member.phone) {
    throw new Error('Select a member with a valid phone number.');
  }
  const trimmedMsg = String(message || '').trim();
  if (trimmedMsg.length < 10) {
    throw new Error('Notification message must be at least 10 characters.');
  }

  const dedupeKey = buildDedupeKey({
    category,
    channel,
    memberId: member.id,
    groupId: group?.id || 'ALL',
    contextKey,
  });

  const activeDup = existingQueue.find(
    (n) =>
      n.dedupeKey === dedupeKey &&
      (n.status === 'queued' || n.status === 'processing')
  );
  if (activeDup) {
    throw new Error(
      `Duplicate queue prevented: ${activeDup.id} is already ${activeDup.status} for ${member.fullName} (${channel}).`
    );
  }

  const nextSeq =
    existingQueue.reduce((max, n) => {
      const num = Number(String(n.id || '').replace(/\D/g, ''));
      return Number.isFinite(num) ? Math.max(max, num) : max;
    }, 800) + 1;

  return {
    id: `MSG-${nextSeq}`,
    dedupeKey,
    category,
    channel,
    memberId: member.id,
    recipientName: member.fullName,
    memberPhone: member.phone,
    groupId: group?.id || null,
    groupName: group?.name || 'General',
    message: trimmedMsg,
    status: 'queued',
    simulated: true,
    retryCount: 0,
    failureReason: '',
    createdAt: nowIso,
    attemptHistory: [
      {
        id: `ATT-${Date.now()}`,
        status: 'queued',
        note: `Queued in mock ${channel} queue (no live provider call)`,
        actor,
        timestamp: nowIso,
      },
    ],
  };
}

/**
 * Simulate processing/delivery transition (or failure) on a queued notification.
 */
export function advanceSimulatedNotification({
  notification,
  targetStatus, // 'processing' | 'sent_simulated' | 'delivered_simulated' | 'failed'
  failureReason = '',
  actor = 'Mock Queue Simulator',
  nowIso = new Date().toISOString(),
}) {
  if (!notification) throw new Error('Notification record not found.');
  if (notification.status === 'cancelled') {
    throw new Error('Cancelled notifications cannot be dispatched.');
  }
  if (!['processing', 'sent_simulated', 'delivered_simulated', 'failed'].includes(targetStatus)) {
    throw new Error('Invalid simulated transition status.');
  }
  if (targetStatus === 'failed' && String(failureReason || '').trim().length < 4) {
    throw new Error('Provide a failure reason when simulating a failed delivery.');
  }

  const note =
    targetStatus === 'failed'
      ? `Simulated failure: ${failureReason.trim()}`
      : targetStatus === 'delivered_simulated'
      ? 'Simulated delivery confirmation (mock mode)'
      : targetStatus === 'sent_simulated'
      ? 'Simulated dispatch complete (mock mode)'
      : 'Picked up by mock worker';

  return {
    ...notification,
    status: targetStatus,
    failureReason: targetStatus === 'failed' ? failureReason.trim() : '',
    attemptHistory: [
      {
        id: `ATT-${Date.now()}`,
        status: targetStatus,
        note,
        actor,
        timestamp: nowIso,
      },
      ...(notification.attemptHistory || []),
    ],
  };
}

export function retryFailedNotification({
  notification,
  actor = 'Organizer Admin',
  nowIso = new Date().toISOString(),
}) {
  if (!notification) throw new Error('Notification record not found.');
  if (notification.status !== 'failed') {
    throw new Error('Only failed notifications can be retried.');
  }

  const nextRetry = (notification.retryCount || 0) + 1;

  return {
    ...notification,
    status: 'queued',
    failureReason: '',
    retryCount: nextRetry,
    attemptHistory: [
      {
        id: `ATT-${Date.now()}`,
        status: 'queued',
        note: `Retry #${nextRetry} queued in mock queue`,
        actor,
        timestamp: nowIso,
      },
      ...(notification.attemptHistory || []),
    ],
  };
}

export function cancelQueuedNotification({
  notification,
  reason = 'Cancelled by organizer',
  actor = 'Organizer Admin',
  nowIso = new Date().toISOString(),
}) {
  if (!notification) throw new Error('Notification record not found.');
  if (notification.status !== 'queued' && notification.status !== 'processing') {
    throw new Error(`Cannot cancel notification in "${notification.status}" state.`);
  }

  return {
    ...notification,
    status: 'cancelled',
    attemptHistory: [
      {
        id: `ATT-${Date.now()}`,
        status: 'cancelled',
        note: String(reason || 'Cancelled by organizer').trim(),
        actor,
        timestamp: nowIso,
      },
      ...(notification.attemptHistory || []),
    ],
  };
}
