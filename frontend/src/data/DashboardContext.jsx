import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import {
  BASELINE_ANALYTICS_HISTORY,
  DECEMBER_EXPECTED_TOTAL,
  DECEMBER_SEED_PRIOR_COLLECTED,
  INITIAL_ACTIVITIES,
  INITIAL_ADMIN_PROFILE,
  INITIAL_ALLOCATIONS,
  INITIAL_ENROLLMENTS,
  INITIAL_GROUPS,
  INITIAL_INSTALLMENT_SCHEDULES,
  INITIAL_MEMBERS,
  INITIAL_NOTIFICATIONS,
  INITIAL_PAYOUTS,
  INITIAL_TRANSACTIONS,
} from './mockDashboardData';
import {
  formatIndianPhone,
  getInclusiveMonthCount,
  validateGroupStep1,
  validateGroupStep2,
  validateGroupStep3,
  validateGroupStep4,
  validateGroupStep5,
  validateMemberForm,
} from '../domain/memberGroupValidation';
import { formatCurrency } from '../utils/formatters';

const DashboardContext = createContext(null);

export function DashboardProvider({ children }) {
  const [admin] = useState(INITIAL_ADMIN_PROFILE);
  const [members, setMembers] = useState(INITIAL_MEMBERS);
  const [groups, setGroups] = useState(INITIAL_GROUPS);
  const [enrollments, setEnrollments] = useState(INITIAL_ENROLLMENTS);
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
    const prevMonthCollected =
      BASELINE_ANALYTICS_HISTORY[BASELINE_ANALYTICS_HISTORY.length - 1].collected;
    const deltaPct = (
      ((collectedThisMonth - prevMonthCollected) / prevMonthCollected) *
      100
    ).toFixed(1);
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

  // Derived Member Directory Summary
  const memberMetrics = useMemo(() => {
    const activeCount = members.filter((m) => m.status === 'active').length;
    const inactiveCount = members.filter((m) => m.status === 'inactive').length;
    const multiGroupCount = members.filter((m) => {
      const groupIds = new Set(
        enrollments.filter((e) => e.memberId === m.id && e.status === 'active').map((e) => e.groupId)
      );
      return groupIds.size > 1;
    }).length;

    return {
      total: members.length,
      active: activeCount,
      inactive: inactiveCount,
      multiGroup: multiGroupCount,
    };
  }, [enrollments, members]);

  // --- Member CRUD & Non-Destructive Status Toggle ---
  const createMember = useCallback(
    (form) => {
      const errors = validateMemberForm(form, members, null);
      if (Object.keys(errors).length > 0) {
        const firstErr = Object.values(errors)[0];
        throw new Error(firstErr);
      }

      const nextNum =
        members.reduce((max, m) => {
          const num = Number(m.id.replace('MEM-', ''));
          return Number.isFinite(num) ? Math.max(max, num) : max;
        }, 0) + 1;
      const newId = `MEM-${String(nextNum).padStart(2, '0')}`;
      const nowIso = new Date().toISOString();

      const newMember = {
        id: newId,
        fullName: form.fullName.trim(),
        phone: formatIndianPhone(form.phone),
        alternatePhone: form.alternatePhone?.trim()
          ? formatIndianPhone(form.alternatePhone)
          : '',
        address: (form.address || '').trim(),
        joinDate: nowIso.slice(0, 10),
        status: form.status === 'inactive' ? 'inactive' : 'active',
        notes: (form.notes || '').trim(),
        activityHistory: [
          {
            id: `MH-${Date.now()}`,
            title: 'Member onboarded to ChitManager directory',
            timestamp: nowIso,
          },
        ],
      };

      setMembers((prev) => [newMember, ...prev]);
      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Member added (${newId})`,
          detail: `${newMember.fullName} · ${newMember.phone}`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'system',
        },
        ...prev,
      ]);

      return newMember;
    },
    [admin.name, members]
  );

  const updateMember = useCallback(
    (memberId, form) => {
      const existing = members.find((m) => m.id === memberId);
      if (!existing) {
        throw new Error('Member record not found.');
      }

      const errors = validateMemberForm(form, members, memberId);
      if (Object.keys(errors).length > 0) {
        const firstErr = Object.values(errors)[0];
        throw new Error(firstErr);
      }

      const nowIso = new Date().toISOString();
      const formattedPhone = formatIndianPhone(form.phone);
      const formattedAlt = form.alternatePhone?.trim()
        ? formatIndianPhone(form.alternatePhone)
        : '';
      const trimmedName = form.fullName.trim();

      const updated = {
        ...existing,
        fullName: trimmedName,
        phone: formattedPhone,
        alternatePhone: formattedAlt,
        address: (form.address || '').trim(),
        notes: (form.notes || '').trim(),
        status: form.status === 'inactive' ? 'inactive' : 'active',
        activityHistory: [
          {
            id: `MH-${Date.now()}`,
            title: 'Member profile updated',
            timestamp: nowIso,
          },
          ...(existing.activityHistory || []),
        ],
      };

      setMembers((prev) => prev.map((m) => (m.id === memberId ? updated : m)));
      // Keep display fields consistent on linked schedules and transactions
      setSchedules((prev) =>
        prev.map((s) =>
          s.memberId === memberId
            ? { ...s, memberName: trimmedName, memberPhone: formattedPhone }
            : s
        )
      );
      setTransactions((prev) =>
        prev.map((t) => (t.memberId === memberId ? { ...t, memberName: trimmedName } : t))
      );

      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Member profile updated (${memberId})`,
          detail: `${trimmedName} · ${formattedPhone}`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'system',
        },
        ...prev,
      ]);

      return updated;
    },
    [admin.name, members]
  );

  const toggleMemberStatus = useCallback(
    (memberId, targetStatus) => {
      const existing = members.find((m) => m.id === memberId);
      if (!existing) {
        throw new Error('Member record not found.');
      }
      const nextStatus = targetStatus || (existing.status === 'active' ? 'inactive' : 'active');
      const nowIso = new Date().toISOString();
      const actionLabel =
        nextStatus === 'inactive'
          ? 'Member deactivated (financial and group history preserved)'
          : 'Member reactivated';

      setMembers((prev) =>
        prev.map((m) =>
          m.id === memberId
            ? {
                ...m,
                status: nextStatus,
                activityHistory: [
                  {
                    id: `MH-${Date.now()}`,
                    title: actionLabel,
                    timestamp: nowIso,
                  },
                  ...(m.activityHistory || []),
                ],
              }
            : m
        )
      );

      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `${nextStatus === 'inactive' ? 'Member deactivated' : 'Member reactivated'} (${memberId})`,
          detail: `${existing.fullName} · Historical records retained`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'system',
        },
        ...prev,
      ]);
    },
    [admin.name, members]
  );

  // --- Chit Group CRUD & Enrollment Management ---
  const createGroup = useCallback(
    (draft) => {
      const stepErrors = {
        ...validateGroupStep1(draft, groups, null),
        ...validateGroupStep2(draft),
        ...validateGroupStep3(draft),
        ...validateGroupStep4(draft),
        ...validateGroupStep5(draft),
      };
      if (Object.keys(stepErrors).length > 0) {
        throw new Error(Object.values(stepErrors)[0]);
      }

      const nextNum =
        groups.reduce((max, g) => {
          const num = Number(g.id.replace('GRP-', ''));
          return Number.isFinite(num) ? Math.max(max, num) : max;
        }, 100) + 1;
      const newGroupId = `GRP-${nextNum}`;
      const nowIso = new Date().toISOString();
      const totalCycles = getInclusiveMonthCount(draft.startMonth, draft.endMonth);

      const newGroup = {
        id: newGroupId,
        name: draft.name.trim(),
        type: draft.type,
        description: (draft.description || '').trim(),
        chitAmount: Math.round(Number(draft.chitAmount)),
        memberCount: Number(draft.memberCount),
        monthlyInstallment: Math.round(Number(draft.monthlyInstallment)),
        startMonth: draft.startMonth,
        endMonth: draft.endMonth,
        currentCycle: 1,
        totalCycles,
        dueDay: Number(draft.dueDay),
        status: draft.status || 'active',
        initialPaymentConfig: {
          mode: draft.initialPaymentConfig.mode,
          amount:
            draft.initialPaymentConfig.mode === 'none'
              ? 0
              : Math.round(Number(draft.initialPaymentConfig.amount)),
          dueDateRule: draft.initialPaymentConfig.dueDateRule,
          accountingTreatment: draft.initialPaymentConfig.accountingTreatment,
          notes: (draft.initialPaymentConfig.notes || '').trim(),
        },
        rules: { ...draft.rules },
      };

      const uniqueMemberIds = Array.from(new Set(draft.assignedMemberIds));
      const newEnrollments = uniqueMemberIds.map((memberId, index) => ({
        id: `ENR-${Date.now()}-${index + 1}`,
        groupId: newGroupId,
        memberId,
        joinedAt: nowIso.slice(0, 10),
        status: 'active',
      }));

      setGroups((prev) => [newGroup, ...prev]);
      setEnrollments((prev) => [...prev, ...newEnrollments]);
      setMembers((prev) =>
        prev.map((m) =>
          uniqueMemberIds.includes(m.id)
            ? {
                ...m,
                activityHistory: [
                  {
                    id: `MH-${Date.now()}-${m.id}`,
                    title: `Enrolled in ${newGroup.name} (${newGroup.type} Chit)`,
                    timestamp: nowIso,
                  },
                  ...(m.activityHistory || []),
                ],
              }
            : m
        )
      );

      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Chit group created (${newGroupId})`,
          detail: `${newGroup.name} · ${newGroup.type} · ${uniqueMemberIds.length}/${newGroup.memberCount} members assigned`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'system',
        },
        ...prev,
      ]);

      return newGroup;
    },
    [admin.name, groups]
  );

  const updateGroup = useCallback(
    (groupId, draft) => {
      const existing = groups.find((g) => g.id === groupId);
      if (!existing) {
        throw new Error('Chit group not found.');
      }

      const stepErrors = {
        ...validateGroupStep1(draft, groups, groupId),
        ...validateGroupStep2(draft),
        ...validateGroupStep3(draft),
        ...validateGroupStep4(draft),
        ...validateGroupStep5(draft),
      };
      if (Object.keys(stepErrors).length > 0) {
        throw new Error(Object.values(stepErrors)[0]);
      }

      const nowIso = new Date().toISOString();
      const totalCycles = getInclusiveMonthCount(draft.startMonth, draft.endMonth);
      const updatedName = draft.name.trim();

      const updatedGroup = {
        ...existing,
        name: updatedName,
        type: draft.type,
        description: (draft.description || '').trim(),
        chitAmount: Math.round(Number(draft.chitAmount)),
        memberCount: Number(draft.memberCount),
        monthlyInstallment: Math.round(Number(draft.monthlyInstallment)),
        startMonth: draft.startMonth,
        endMonth: draft.endMonth,
        totalCycles,
        dueDay: Number(draft.dueDay),
        status: draft.status || existing.status,
        initialPaymentConfig: {
          mode: draft.initialPaymentConfig.mode,
          amount:
            draft.initialPaymentConfig.mode === 'none'
              ? 0
              : Math.round(Number(draft.initialPaymentConfig.amount)),
          dueDateRule: draft.initialPaymentConfig.dueDateRule,
          accountingTreatment: draft.initialPaymentConfig.accountingTreatment,
          notes: (draft.initialPaymentConfig.notes || '').trim(),
        },
        rules: { ...draft.rules },
      };

      const uniqueMemberIds = Array.from(new Set(draft.assignedMemberIds));

      setGroups((prev) => prev.map((g) => (g.id === groupId ? updatedGroup : g)));
      setEnrollments((prev) => {
        const others = prev.filter((e) => e.groupId !== groupId);
        const existingForGroup = prev.filter((e) => e.groupId === groupId);
        const nextForGroup = uniqueMemberIds.map((memberId, index) => {
          const prior = existingForGroup.find((e) => e.memberId === memberId);
          return (
            prior || {
              id: `ENR-${Date.now()}-${index + 1}`,
              groupId,
              memberId,
              joinedAt: nowIso.slice(0, 10),
              status: 'active',
            }
          );
        });
        return [...others, ...nextForGroup];
      });

      setSchedules((prev) =>
        prev.map((s) => (s.groupId === groupId ? { ...s, groupName: updatedName } : s))
      );
      setTransactions((prev) =>
        prev.map((t) => (t.groupId === groupId ? { ...t, groupName: updatedName } : t))
      );
      setAllocations((prev) =>
        prev.map((a) => {
          const sch = schedules.find((s) => s.id === a.scheduleId);
          return sch && sch.groupId === groupId ? { ...a, groupName: updatedName } : a;
        })
      );

      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Chit group updated (${groupId})`,
          detail: `${updatedName} · ${uniqueMemberIds.length}/${updatedGroup.memberCount} members`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'system',
        },
        ...prev,
      ]);

      return updatedGroup;
    },
    [admin.name, groups, schedules]
  );

  const assignMemberToGroup = useCallback(
    (groupId, memberId) => {
      const group = groups.find((g) => g.id === groupId);
      const member = members.find((m) => m.id === memberId);
      if (!group) throw new Error('Chit group not found.');
      if (!member) throw new Error('Member not found.');
      if (member.status !== 'active') {
        throw new Error('Inactive members cannot be assigned to a group.');
      }

      const currentForGroup = enrollments.filter(
        (e) => e.groupId === groupId && e.status === 'active'
      );
      if (currentForGroup.some((e) => e.memberId === memberId)) {
        throw new Error(`${member.fullName} is already assigned to ${group.name}.`);
      }
      if (currentForGroup.length >= group.memberCount) {
        throw new Error(`${group.name} has reached its capacity of ${group.memberCount} members.`);
      }

      const nowIso = new Date().toISOString();
      const newEnrollment = {
        id: `ENR-${Date.now()}`,
        groupId,
        memberId,
        joinedAt: nowIso.slice(0, 10),
        status: 'active',
      };

      setEnrollments((prev) => [...prev, newEnrollment]);
      setMembers((prev) =>
        prev.map((m) =>
          m.id === memberId
            ? {
                ...m,
                activityHistory: [
                  {
                    id: `MH-${Date.now()}`,
                    title: `Assigned to ${group.name} (${group.type} Chit)`,
                    timestamp: nowIso,
                  },
                  ...(m.activityHistory || []),
                ],
              }
            : m
        )
      );
      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Member assigned to ${group.name}`,
          detail: `${member.fullName} added to ${group.id}`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'system',
        },
        ...prev,
      ]);
    },
    [admin.name, enrollments, groups, members]
  );

  const removeMemberFromGroup = useCallback(
    (groupId, memberId) => {
      const group = groups.find((g) => g.id === groupId);
      const member = members.find((m) => m.id === memberId);
      if (!group || !member) return;

      const nowIso = new Date().toISOString();
      setEnrollments((prev) =>
        prev.filter((e) => !(e.groupId === groupId && e.memberId === memberId))
      );
      setMembers((prev) =>
        prev.map((m) =>
          m.id === memberId
            ? {
                ...m,
                activityHistory: [
                  {
                    id: `MH-${Date.now()}`,
                    title: `Removed from ${group.name}`,
                    timestamp: nowIso,
                  },
                  ...(m.activityHistory || []),
                ],
              }
            : m
        )
      );
      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Member removed from ${group.name}`,
          detail: `${member.fullName} unassigned from ${group.id}`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'system',
        },
        ...prev,
      ]);
    },
    [admin.name, groups, members]
  );

  // --- Phase 2 Payment & Mock Reminder Actions ---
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
      members,
      memberMetrics,
      groups,
      enrollments,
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
      createMember,
      updateMember,
      toggleMemberStatus,
      createGroup,
      updateGroup,
      assignMemberToGroup,
      removeMemberFromGroup,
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
      assignMemberToGroup,
      createGroup,
      createMember,
      enrollments,
      groups,
      markAllNotificationsRead,
      markNotificationRead,
      memberMetrics,
      members,
      metrics,
      notifications,
      openSchedules,
      payouts,
      queueMockReminder,
      recordPayment,
      removeMemberFromGroup,
      schedules,
      toggleMemberStatus,
      transactions,
      unreadNotificationCount,
      updateGroup,
      updateMember,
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
