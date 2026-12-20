import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import {
  BASELINE_ANALYTICS_HISTORY,
  DECEMBER_EXPECTED_TOTAL,
  DECEMBER_SEED_PRIOR_COLLECTED,
  INITIAL_ACTIVITIES,
  INITIAL_ADMIN_PROFILE,
  INITIAL_ALLOCATIONS,
  INITIAL_GROUPS,
  INITIAL_INSTALLMENT_SCHEDULES,
  INITIAL_NOTIFICATIONS,
  INITIAL_PAYOUTS,
  INITIAL_TRANSACTIONS,
} from './mockDashboardData';
import { formatCurrency } from '../utils/formatters';

const DashboardContext = createContext(null);

export function DashboardProvider({ children }) {
  const [admin] = useState(INITIAL_ADMIN_PROFILE);
  const [groups] = useState(INITIAL_GROUPS);
  const [schedules, setSchedules] = useState(INITIAL_INSTALLMENT_SCHEDULES);
  const [transactions, setTransactions] = useState(INITIAL_TRANSACTIONS);
  const [allocations, setAllocations] = useState(INITIAL_ALLOCATIONS);
  const [payouts] = useState(INITIAL_PAYOUTS);
  const [notifications, setNotifications] = useState(INITIAL_NOTIFICATIONS);
  const [activities, setActivities] = useState(INITIAL_ACTIVITIES);

  // Derived financial metrics — never hardcoded
  const metrics = useMemo(() => {
    const decemberTransactionSum = transactions
      .filter((t) => t.receivedAt.startsWith('2026-12') && t.transactionType === 'receipt')
      .reduce((sum, t) => sum + t.amount, 0);

    const collectedThisMonth = DECEMBER_SEED_PRIOR_COLLECTED + decemberTransactionSum;
    const prevMonthCollected = BASELINE_ANALYTICS_HISTORY[BASELINE_ANALYTICS_HISTORY.length - 1].collected;
    const deltaPct = (((collectedThisMonth - prevMonthCollected) / prevMonthCollected) * 100).toFixed(1);
    const deltaPrefix = Number(deltaPct) >= 0 ? '+' : '';

    const openSchedules = schedules.filter((s) => s.expectedAmount - s.allocatedAmount > 0);
    const outstandingDues = openSchedules.reduce(
      (sum, s) => sum + (s.expectedAmount - s.allocatedAmount),
      0
    );
    const overdueCount = openSchedules.filter((s) => s.status === 'overdue').length;

    const activeGroups = groups.filter((g) => g.status === 'active');
    const auctionCount = activeGroups.filter((g) => g.type === 'Auction').length;
    const friendshipCount = activeGroups.filter((g) => g.type === 'Friendship').length;

    const openPayouts = payouts.filter((p) => p.status === 'pending' || p.status === 'approved');
    const pendingPayoutAmount = openPayouts.reduce((sum, p) => sum + p.amount, 0);

    return {
      collectedThisMonth,
      collectedComparison: `${deltaPrefix}${deltaPct}% vs Nov 2026`,
      collectedTone: Number(deltaPct) >= 0 ? 'success' : 'warning',
      outstandingDues,
      outstandingComparison: `${openSchedules.length} open · ${overdueCount} overdue`,
      outstandingTone: overdueCount > 0 ? 'danger' : 'warning',
      activeGroupCount: activeGroups.length,
      activeGroupComparison: `${auctionCount} Auction · ${friendshipCount} Friendship`,
      pendingPayoutAmount,
      pendingPayoutCount: openPayouts.length,
      pendingPayoutComparison: `${openPayouts.length} payouts awaiting release`,
    };
  }, [groups, payouts, schedules, transactions]);

  const analyticsSeries = useMemo(() => {
    const decemberPoint = {
      key: '2026-12',
      month: 'Dec',
      expected: DECEMBER_EXPECTED_TOTAL,
      collected: metrics.collectedThisMonth,
    };
    return [...BASELINE_ANALYTICS_HISTORY, decemberPoint];
  }, [metrics.collectedThisMonth]);

  const openSchedules = useMemo(
    () =>
      schedules
        .map((s) => ({
          ...s,
          remainingAmount: Math.max(0, s.expectedAmount - s.allocatedAmount),
        }))
        .filter((s) => s.remainingAmount > 0),
    [schedules]
  );

  const recordPayment = useCallback(
    ({ scheduleId, amount, paymentMethod, referenceNumber, notes }) => {
      const target = schedules.find((s) => s.id === scheduleId);
      if (!target) {
        throw new Error('Selected installment obligation was not found.');
      }

      const remaining = target.expectedAmount - target.allocatedAmount;
      const numericAmount = Math.round(Number(amount));
      if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
        throw new Error('Payment amount must be greater than zero.');
      }
      if (numericAmount > remaining) {
        throw new Error(`Amount exceeds remaining obligation of ${formatCurrency(remaining)}.`);
      }

      const nextAllocated = target.allocatedAmount + numericAmount;
      const nextStatus = nextAllocated >= target.expectedAmount ? 'paid' : 'partial';
      const nowIso = new Date().toISOString();
      const seq = 49 + (transactions.length - INITIAL_TRANSACTIONS.length);
      const txnId = `TXN-${9000 + seq}`;
      const receiptNumber = `RCPT-2612-${String(seq).padStart(3, '0')}`;

      const newTransaction = {
        id: txnId,
        receiptNumber,
        transactionType: 'receipt',
        memberId: target.memberId,
        memberName: target.memberName,
        groupId: target.groupId,
        groupName: target.groupName,
        cycleNumber: target.cycleNumber,
        amount: numericAmount,
        paymentMethod,
        referenceNumber: referenceNumber.trim() || `${paymentMethod.toUpperCase()}-${seq}`,
        receivedAt: nowIso,
        status: nextStatus === 'paid' ? 'completed' : 'partial',
        notes: notes.trim() || `Allocated to Cycle ${target.cycleNumber} installment.`,
      };

      const newAllocation = {
        id: `ALC-${500 + allocations.length + 1}`,
        transactionId: txnId,
        scheduleId: target.id,
        groupName: target.groupName,
        cycleNumber: target.cycleNumber,
        allocatedAmount: numericAmount,
        createdAt: nowIso,
      };

      setSchedules((prev) =>
        prev.map((item) =>
          item.id === scheduleId
            ? { ...item, allocatedAmount: nextAllocated, status: nextStatus }
            : item
        )
      );
      setTransactions((prev) => [newTransaction, ...prev]);
      setAllocations((prev) => [newAllocation, ...prev]);

      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `${nextStatus === 'paid' ? 'Installment settled' : 'Partial payment recorded'} (${receiptNumber})`,
          detail: `${target.memberName} · ${target.groupName} · ${formatCurrency(numericAmount)} via ${paymentMethod}`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'payment',
        },
        ...prev,
      ]);

      setNotifications((prev) => [
        {
          id: `NTF-${Date.now()}`,
          title: `Payment allocated — ${target.memberName}`,
          description: `${formatCurrency(numericAmount)} applied to ${target.groupName} Cycle ${target.cycleNumber}.`,
          category: 'payment',
          createdAt: nowIso,
          read: false,
        },
        ...prev,
      ]);

      return newTransaction;
    },
    [admin.name, allocations.length, schedules, transactions.length]
  );

  const queueMockReminder = useCallback(
    ({ scheduleId, channel, message }) => {
      const target = schedules.find((s) => s.id === scheduleId);
      if (!target) {
        throw new Error('Target installment was not found.');
      }

      const nowIso = new Date().toISOString();
      const remaining = target.expectedAmount - target.allocatedAmount;

      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Simulated ${channel} reminder logged`,
          detail: `${target.memberName} (${target.memberPhone}) · Balance ${formatCurrency(remaining)} · Mock mode only`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'reminder',
        },
        ...prev,
      ]);

      setNotifications((prev) => [
        {
          id: `NTF-${Date.now()}`,
          title: `Mock ${channel} reminder queued`,
          description:
            message?.trim() ||
            `Queued simulated ${channel} reminder for ${target.memberName} (${formatCurrency(remaining)} due). Live delivery starts in Phase 9.`,
          category: 'reminder',
          createdAt: nowIso,
          read: false,
          simulated: true,
        },
        ...prev,
      ]);
    },
    [admin.name, schedules]
  );

  const markNotificationRead = useCallback((id) => {
    setNotifications((prev) =>
      prev.map((item) => (item.id === id ? { ...item, read: true } : item))
    );
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((item) => ({ ...item, read: true })));
  }, []);

  const unreadNotificationCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const value = useMemo(
    () => ({
      admin,
      groups,
      schedules,
      openSchedules,
      transactions,
      allocations,
      payouts,
      analyticsSeries,
      metrics,
      notifications,
      unreadNotificationCount,
      activities,
      recordPayment,
      queueMockReminder,
      markNotificationRead,
      markAllNotificationsRead,
    }),
    [
      activities,
      admin,
      allocations,
      analyticsSeries,
      groups,
      markAllNotificationsRead,
      markNotificationRead,
      metrics,
      notifications,
      openSchedules,
      payouts,
      queueMockReminder,
      recordPayment,
      schedules,
      transactions,
      unreadNotificationCount,
    ]
  );

  return <DashboardContext.Provider value={value}>{children}</DashboardContext.Provider>;
}

export function useDashboardData() {
  const context = useContext(DashboardContext);
  if (!context) {
    throw new Error('useDashboardData must be used within a DashboardProvider');
  }
  return context;
}
