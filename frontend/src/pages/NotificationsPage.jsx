import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Eye,
  Info,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Search,
  Send,
  XCircle,
} from 'lucide-react';
import {
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTable,
  Drawer,
  Dropdown,
  EmptyState,
  Input,
  MetricCard,
  Modal,
  Select,
  StatusBadge,
  useToast,
} from '../components/ui';
import { useDashboardData } from '../data/DashboardContext';
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CHANNELS,
  renderNotificationTemplate,
} from '../domain/notificationEngine';
import { formatDate, formatRelativeTime } from '../utils/formatters';

const STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'queued', label: 'Queued (mock)' },
  { value: 'processing', label: 'Processing (mock)' },
  { value: 'sent_simulated', label: 'Sent (simulated)' },
  { value: 'delivered_simulated', label: 'Delivered (simulated)' },
  { value: 'failed', label: 'Failed' },
  { value: 'cancelled', label: 'Cancelled' },
];

export function NotificationsPage() {
  const { addToast } = useToast();
  const {
    cancelNotification,
    groups,
    members,
    notificationQueue,
    queueNotification,
    retryNotification,
    simulateNotificationState,
  } = useDashboardData();

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [channelFilter, setChannelFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const [composeOpen, setComposeOpen] = useState(false);
  const [activeNotificationId, setActiveNotificationId] = useState(null);
  const [failTarget, setFailTarget] = useState(null);
  const [failReasonInput, setFailReasonInput] = useState('Simulated gateway timeout (mock)');

  // Compose modal state
  const [category, setCategory] = useState('upcoming_due');
  const [channel, setChannel] = useState('SMS');
  const [memberId, setMemberId] = useState('');
  const [groupId, setGroupId] = useState('');
  const [cycleNumber, setCycleNumber] = useState('8');
  const [summaryLabel, setSummaryLabel] = useState('');
  const [messageText, setMessageText] = useState('');
  const [composeError, setComposeError] = useState('');

  const activeMembers = useMemo(
    () => members.filter((m) => m.status === 'active'),
    [members]
  );

  useEffect(() => {
    if (!composeOpen) return;
    const firstMember = activeMembers[0] || members[0];
    const firstGroup = groups[0] || null;
    setCategory('upcoming_due');
    setChannel('SMS');
    setMemberId(firstMember?.id || '');
    setGroupId(firstGroup?.id || '');
    setCycleNumber(String(firstGroup?.currentCycle || 1));
    setSummaryLabel('');
    setComposeError('');
    setMessageText(
      renderNotificationTemplate({
        category: 'upcoming_due',
        memberName: firstMember?.fullName,
        groupName: firstGroup?.name,
        cycleNumber: firstGroup?.currentCycle || 1,
        dueDate: '2026-12-24',
      })
    );
  }, [composeOpen, activeMembers, groups, members]);

  function refreshTemplate({
    nextCategory = category,
    nextMemberId = memberId,
    nextGroupId = groupId,
    nextCycle = cycleNumber,
    nextSummary = summaryLabel,
  }) {
    const mem = members.find((m) => m.id === nextMemberId);
    const grp = groups.find((g) => g.id === nextGroupId);
    setMessageText(
      renderNotificationTemplate({
        category: nextCategory,
        memberName: mem?.fullName,
        groupName: grp?.name,
        cycleNumber: nextCycle,
        dueDate: grp ? `Day ${grp.dueDay} monthly` : undefined,
        summaryLabel: nextSummary,
      })
    );
  }

  const filteredQueue = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notificationQueue.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (channelFilter !== 'all' && item.channel !== channelFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (q) {
        const hay = `${item.id} ${item.recipientName} ${item.memberPhone} ${item.groupName} ${item.message}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [categoryFilter, channelFilter, notificationQueue, searchQuery, statusFilter]);

  const stats = useMemo(() => {
    const queued = notificationQueue.filter(
      (n) => n.status === 'queued' || n.status === 'processing'
    ).length;
    const simulatedSent = notificationQueue.filter(
      (n) => n.status === 'sent_simulated' || n.status === 'delivered_simulated'
    ).length;
    const failed = notificationQueue.filter((n) => n.status === 'failed').length;
    const cancelled = notificationQueue.filter((n) => n.status === 'cancelled').length;
    return { queued, simulatedSent, failed, cancelled };
  }, [notificationQueue]);

  const activeNotification = useMemo(
    () => notificationQueue.find((n) => n.id === activeNotificationId) || null,
    [activeNotificationId, notificationQueue]
  );

  function handleQueueSubmit(event) {
    event.preventDefault();
    setComposeError('');
    try {
      const created = queueNotification({
        category,
        channel,
        memberId,
        groupId,
        contextKey: `cycle-${cycleNumber || 'general'}`,
        message: messageText,
      });
      addToast({
        title: `Simulated ${created.channel} queued (${created.id})`,
        description: `Added to mock queue for ${created.recipientName}. No real message was sent.`,
        variant: 'info',
      });
      setComposeOpen(false);
    } catch (err) {
      setComposeError(err.message || 'Could not queue simulated notification.');
    }
  }

  function handleAdvance(item, targetStatus) {
    try {
      const updated = simulateNotificationState({
        notificationId: item.id,
        targetStatus,
      });
      addToast({
        title: `Mock status updated (${updated.id})`,
        description: `${updated.recipientName} → ${targetStatus.replace(/_/g, ' ')} (mock simulation).`,
        variant: 'info',
      });
    } catch (err) {
      addToast({ title: 'Update failed', description: err.message, variant: 'danger' });
    }
  }

  function handleRetry(item) {
    try {
      const updated = retryNotification(item.id);
      addToast({
        title: `Retry queued (${updated.id})`,
        description: `${updated.recipientName} · Retry attempt #${updated.retryCount} (mock queue).`,
        variant: 'info',
      });
    } catch (err) {
      addToast({ title: 'Retry failed', description: err.message, variant: 'danger' });
    }
  }

  function handleCancel(item) {
    try {
      const updated = cancelNotification({
        notificationId: item.id,
        reason: 'Cancelled by organizer before simulated dispatch',
      });
      addToast({
        title: `Notification cancelled (${updated.id})`,
        description: `${updated.recipientName} removed from active queue.`,
        variant: 'warning',
      });
    } catch (err) {
      addToast({ title: 'Cancel failed', description: err.message, variant: 'danger' });
    }
  }

  function handleConfirmSimFail(event) {
    event.preventDefault();
    if (!failTarget) return;
    try {
      simulateNotificationState({
        notificationId: failTarget.id,
        targetStatus: 'failed',
        failureReason: failReasonInput,
      });
      addToast({
        title: `Simulated failure recorded (${failTarget.id})`,
        description: 'Notification marked Failed in mock queue; ready to test Retry.',
        variant: 'warning',
      });
      setFailTarget(null);
    } catch (err) {
      addToast({ title: 'Simulation failed', description: err.message, variant: 'danger' });
    }
  }

  const categoryLabelMap = useMemo(
    () => new Map(NOTIFICATION_CATEGORIES.map((c) => [c.value, c.label])),
    []
  );

  const columns = [
    {
      key: 'id',
      header: 'Message ID',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-medium text-ink-primary">{row.id}</p>
          <p className="text-[11px] text-ink-secondary">{formatRelativeTime(row.createdAt)}</p>
        </div>
      ),
    },
    {
      key: 'recipientName',
      header: 'Recipient & phone',
      render: (row) => (
        <div>
          <p className="whitespace-nowrap font-medium text-ink-primary">{row.recipientName}</p>
          <p className="font-mono text-xs text-ink-secondary">{row.memberPhone}</p>
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Category & group',
      render: (row) => (
        <div>
          <p className="text-xs font-medium text-ink-primary">
            {categoryLabelMap.get(row.category) || row.category}
          </p>
          <p className="text-xs text-ink-secondary">{row.groupName}</p>
        </div>
      ),
    },
    {
      key: 'channel',
      header: 'Channel',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <span className="inline-flex items-center rounded-[6px] border border-border bg-canvas px-2 py-0.5 text-xs font-medium text-ink-primary">
          {row.channel} (Mock)
        </span>
      ),
    },
    {
      key: 'retryCount',
      header: 'Retries',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (row) => (
        <span className="font-mono text-xs text-ink-primary tabular-nums">{row.retryCount}</span>
      ),
    },
    {
      key: 'status',
      header: 'Delivery status',
      cellClassName: 'whitespace-nowrap',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      cellClassName: 'whitespace-nowrap',
      render: (row) => {
        const items = [
          {
            key: 'view',
            label: 'View message & history',
            icon: Eye,
            onClick: () => setActiveNotificationId(row.id),
          },
        ];

        if (row.status === 'queued' || row.status === 'processing') {
          items.push({
            key: 'sim-sent',
            label: 'Simulate sent',
            icon: Send,
            onClick: () => handleAdvance(row, 'sent_simulated'),
          });
          items.push({
            key: 'sim-delivered',
            label: 'Simulate delivered',
            icon: Check,
            onClick: () => handleAdvance(row, 'delivered_simulated'),
          });
          items.push({
            key: 'sim-fail',
            label: 'Simulate failure',
            icon: AlertTriangle,
            onClick: () => {
              setFailTarget(row);
              setFailReasonInput('Simulated gateway timeout (mock)');
            },
          });
          items.push({ type: 'divider' });
          items.push({
            key: 'cancel',
            label: 'Cancel queued',
            icon: XCircle,
            variant: 'danger',
            onClick: () => handleCancel(row),
          });
        } else if (row.status === 'sent_simulated') {
          items.push({
            key: 'sim-delivered',
            label: 'Simulate delivered',
            icon: Check,
            onClick: () => handleAdvance(row, 'delivered_simulated'),
          });
        } else if (row.status === 'failed') {
          items.unshift({
            key: 'retry',
            label: 'Retry failed notification',
            icon: RefreshCw,
            onClick: () => handleRetry(row),
          });
        }

        return (
          <Dropdown
            align="right"
            widthClass="w-56"
            trigger={
              <button
                type="button"
                aria-label={`Actions for ${row.id}`}
                className="inline-flex h-8 w-8 items-center justify-center rounded-control border border-transparent text-ink-secondary transition-colors hover:border-border hover:bg-canvas hover:text-ink-primary"
              >
                <MoreHorizontal className="h-4 w-4" strokeWidth={1.5} />
              </button>
            }
            items={items}
          />
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink-primary">
            Notification center
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Preview templates, manage simulated SMS & WhatsApp queues, and track retry attempts
          </p>
        </div>

        <Button variant="primary" leftIcon={Plus} onClick={() => setComposeOpen(true)}>
          Compose simulated notification
        </Button>
      </div>

      {/* Explicit Mock Mode Notice */}
      <div className="flex items-start gap-2.5 rounded-control border border-[#F3DFB5] bg-status-warning-bg px-4 py-3 text-xs text-[#8F6210]">
        <Info className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
        <p className="leading-4">
          <strong>Simulation Mode Active:</strong> Live SMS and WhatsApp Business gateways are
          not connected. Statuses labeled <em>Queued (simulated)</em>, <em>Sent (simulated)</em>,
          and <em>Delivered (simulated)</em> reflect local queue simulation only.
        </p>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Active queued"
          value={String(stats.queued)}
          comparison="Awaiting simulated dispatch"
          tone="neutral"
        />
        <MetricCard
          label="Sent / delivered (mock)"
          value={String(stats.simulatedSent)}
          comparison="Simulated completions"
          tone="success"
        />
        <MetricCard
          label="Failed (needs retry)"
          value={String(stats.failed)}
          comparison="Eligible for retry"
          tone={stats.failed > 0 ? 'danger' : 'neutral'}
        />
        <MetricCard
          label="Cancelled"
          value={String(stats.cancelled)}
          comparison="Stopped before dispatch"
          tone="neutral"
        />
      </div>

      <Card>
        <CardHeader
          action={
            <span className="font-mono text-xs text-ink-secondary tabular-nums">
              {filteredQueue.length} message(s)
            </span>
          }
        >
          <CardTitle>Simulated notification history & queue</CardTitle>
          <CardDescription>
            Duplicate active queue entries are prevented per recipient, category, channel, and
            context
          </CardDescription>
        </CardHeader>

        <div className="flex flex-col gap-3 border-b border-border bg-[#FAFBFD] px-5 py-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-secondary"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <input
              id="notifications-search"
              name="notificationsSearch"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search member, phone, or group"
              aria-label="Search notifications"
              className="h-9 w-full rounded-control border border-border bg-surface pl-9 pr-3 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:flex lg:items-center">
            <Select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              options={[
                { value: 'all', label: 'All categories' },
                ...NOTIFICATION_CATEGORIES,
              ]}
              className="lg:w-48"
            />
            <Select
              aria-label="Filter by channel"
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              options={[
                { value: 'all', label: 'All channels' },
                ...NOTIFICATION_CHANNELS.map((c) => ({ value: c, label: c })),
              ]}
              className="lg:w-32"
            />
            <Select
              aria-label="Filter by delivery status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              options={STATUS_FILTER_OPTIONS}
              className="lg:w-44"
            />
          </div>
        </div>

        {filteredQueue.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={Send}
              title="No notifications in queue"
              description="Compose a simulated SMS or WhatsApp notification using reusable templates."
            />
          </div>
        ) : (
          <DataTable
            columns={columns}
            data={filteredQueue}
            onRowClick={(row) => setActiveNotificationId(row.id)}
          />
        )}
      </Card>

      {/* Compose Simulated Notification Modal */}
      <Modal
        open={composeOpen}
        onClose={() => setComposeOpen(false)}
        title="Compose simulated notification"
        description="Preview message content before queuing in local mock mode."
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setComposeOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="compose-notification-form" leftIcon={Send}>
              Add to simulated queue
            </Button>
          </>
        }
      >
        <form id="compose-notification-form" onSubmit={handleQueueSubmit} className="space-y-4">
          {composeError ? (
            <div className="rounded-control border border-[#F6D0D0] bg-status-danger-bg px-3 py-2 text-xs font-medium text-[#B33939]">
              {composeError}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label="Notification category"
              required
              value={category}
              onChange={(e) => {
                const next = e.target.value;
                setCategory(next);
                setComposeError('');
                refreshTemplate({ nextCategory: next });
              }}
              options={NOTIFICATION_CATEGORIES}
            />
            <Select
              label="Channel (simulated)"
              required
              value={channel}
              onChange={(e) => {
                setChannel(e.target.value);
                setComposeError('');
              }}
              options={NOTIFICATION_CHANNELS.map((c) => ({
                value: c,
                label: `${c} (Simulated)`,
              }))}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label="Recipient member"
              required
              value={memberId}
              onChange={(e) => {
                const next = e.target.value;
                setMemberId(next);
                setComposeError('');
                refreshTemplate({ nextMemberId: next });
              }}
              options={members.map((m) => ({
                value: m.id,
                label: `${m.fullName} (${m.phone})`,
              }))}
            />
            <Select
              label="Chit group"
              value={groupId}
              onChange={(e) => {
                const next = e.target.value;
                setGroupId(next);
                const grp = groups.find((g) => g.id === next);
                const nextCyc = String(grp?.currentCycle || cycleNumber);
                setCycleNumber(nextCyc);
                setComposeError('');
                refreshTemplate({ nextGroupId: next, nextCycle: nextCyc });
              }}
              options={groups.map((g) => ({ value: g.id, label: g.name }))}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input
              label="Cycle / Context"
              value={cycleNumber}
              onChange={(e) => {
                const next = e.target.value;
                setCycleNumber(next);
                setComposeError('');
                refreshTemplate({ nextCycle: next });
              }}
            />
            <Input
              label="Optional summary detail (privacy-safe)"
              containerClassName="sm:col-span-2"
              value={summaryLabel}
              onChange={(e) => {
              const next = e.target.value;
              setSummaryLabel(next);
              refreshTemplate({ nextSummary: next });
            }}
            placeholder="e.g. Receipt RCPT-2612-048 or Approved for release"
          />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="notif-preview-msg" className="text-[13px] font-medium text-ink-primary">
              Message preview
            </label>
            <textarea
              id="notif-preview-msg"
              rows={3}
              value={messageText}
              onChange={(e) => {
                setMessageText(e.target.value);
                setComposeError('');
              }}
              className="w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-ink-primary focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
            <p className="text-[11px] text-ink-secondary">
              Sensitive bank account details are omitted from member notification templates.
            </p>
          </div>
        </form>
      </Modal>

      {/* Simulate Failure Modal */}
      <Modal
        open={Boolean(failTarget)}
        onClose={() => setFailTarget(null)}
        title="Simulate delivery failure"
        description={failTarget ? `${failTarget.id} · ${failTarget.recipientName}` : ''}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setFailTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" form="sim-fail-form" variant="danger">
              Mark failed (mock)
            </Button>
          </>
        }
      >
        <form id="sim-fail-form" onSubmit={handleConfirmSimFail} className="space-y-4">
          <Input
            label="Simulated failure reason"
            required
            value={failReasonInput}
            onChange={(e) => setFailReasonInput(e.target.value)}
          />
        </form>
      </Modal>

      {/* Notification Detail & Attempt History Drawer */}
      <Drawer
        open={Boolean(activeNotification)}
        onClose={() => setActiveNotificationId(null)}
        title={activeNotification ? `${activeNotification.id} · ${activeNotification.channel}` : ''}
        subtitle={
          activeNotification
            ? `${activeNotification.recipientName} (${activeNotification.memberPhone})`
            : ''
        }
        width="lg"
        footer={
          <>
            {activeNotification?.status === 'failed' ? (
              <Button
                variant="primary"
                leftIcon={RefreshCw}
                onClick={() => handleRetry(activeNotification)}
              >
                Retry failed notification
              </Button>
            ) : null}
            {(activeNotification?.status === 'queued' ||
              activeNotification?.status === 'processing') ? (
              <Button
                variant="danger"
                leftIcon={XCircle}
                onClick={() => handleCancel(activeNotification)}
              >
                Cancel queued
              </Button>
            ) : null}
            <Button variant="secondary" onClick={() => setActiveNotificationId(null)}>
              Close
            </Button>
          </>
        }
      >
        {activeNotification ? (
          <div className="space-y-5 text-sm">
            <div className="flex items-center justify-between rounded-card border border-border bg-canvas p-4">
              <div>
                <p className="text-xs text-ink-secondary">
                  {categoryLabelMap.get(activeNotification.category) || activeNotification.category}
                </p>
                <p className="mt-0.5 text-sm font-semibold text-ink-primary">
                  {activeNotification.groupName}
                </p>
              </div>
              <StatusBadge status={activeNotification.status} />
            </div>

            {activeNotification.status === 'failed' && activeNotification.failureReason ? (
              <div className="flex items-start gap-2 rounded-control border border-[#F6D0D0] bg-status-danger-bg px-3.5 py-2.5 text-xs text-[#B33939]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
                <span>{activeNotification.failureReason}</span>
              </div>
            ) : null}

            <div>
              <h3 className="text-xs font-semibold text-ink-secondary">Message preview</h3>
              <p className="mt-2 rounded-card border border-border bg-surface p-4 text-[13px] leading-5 text-ink-primary">
                {activeNotification.message}
              </p>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-ink-secondary">
                Attempt history ({(activeNotification.attemptHistory || []).length}) · Retry count:{' '}
                {activeNotification.retryCount}
              </h3>
              <ul className="mt-2 divide-y divide-border rounded-card border border-border bg-surface text-xs">
                {(activeNotification.attemptHistory || []).map((att) => (
                  <li key={att.id} className="px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-ink-primary">{att.note}</span>
                      <StatusBadge status={att.status} />
                    </div>
                    <p className="mt-1 text-[11px] text-ink-secondary">
                      {att.actor} · {formatDate(att.timestamp)} ({formatRelativeTime(att.timestamp)})
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : null}
      </Drawer>
    </div>
  );
}
