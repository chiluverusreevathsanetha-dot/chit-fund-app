import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import {
  APP_REFERENCE_DATE,
  BASELINE_ANALYTICS_HISTORY,
  DECEMBER_EXPECTED_TOTAL,
  DECEMBER_SEED_PRIOR_COLLECTED,
  INITIAL_ACTIVITIES,
  INITIAL_ADMIN_PROFILE,
  INITIAL_ALLOCATIONS,
  INITIAL_AUDIT_LOGS,
  INITIAL_AUCTIONS,
  INITIAL_DIVIDENDS,
  INITIAL_ENROLLMENTS,
  INITIAL_FRIENDSHIP_RECIPIENTS,
  INITIAL_GROUPS,
  INITIAL_INITIAL_OBLIGATIONS,
  INITIAL_INSTALLMENT_SCHEDULES,
  INITIAL_MEMBERS,
  INITIAL_NOTIFICATION_QUEUE,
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
import {
  applyFutureScheduleUpdate,
  createCompensatingReversal,
  fromPaise,
  getReversalForTransaction,
  hydrateObligation,
  previewInitialPaymentObligations,
  previewInstallmentSchedules,
  processPaymentTransaction,
  toPaise,
} from '../domain/financialLedger';
import {
  applyAuctionCorrectionRecord,
  approvePayoutRecord,
  assignFriendshipRecipientRecord,
  confirmPayoutDisbursement,
  createAuctionCycleRecord,
  evaluateAuctionEligibility,
  finalizeAuctionRecord,
  generateDividendRecord,
  generatePayoutFromSource,
  markPayoutFailedRecord,
  retryFailedPayoutRecord,
  updateFriendshipRecipientRecord,
} from '../domain/auctionDividendEngine';
import {
  advanceSimulatedNotification,
  cancelQueuedNotification,
  queueSimulatedNotification,
  retryFailedNotification,
} from '../domain/notificationEngine';
import { appendAuditRecord, createAuditRecord } from '../domain/auditEngine';
import { runFinancialReconciliation } from '../domain/reconciliationEngine';
import { INITIAL_APP_SETTINGS, validateSettings } from '../domain/settingsEngine';
import { formatCurrency } from '../utils/formatters';

const DashboardContext = createContext(null);

export function DashboardProvider({ children }) {
  const [admin] = useState(INITIAL_ADMIN_PROFILE);
  const [members, setMembers] = useState(INITIAL_MEMBERS);
  const [groups, setGroups] = useState(INITIAL_GROUPS);
  const [enrollments, setEnrollments] = useState(INITIAL_ENROLLMENTS);
  const [rawSchedules, setRawSchedules] = useState(INITIAL_INSTALLMENT_SCHEDULES);
  const [rawInitialObligations, setRawInitialObligations] = useState(INITIAL_INITIAL_OBLIGATIONS);
  const [transactions, setTransactions] = useState(INITIAL_TRANSACTIONS);
  const [allocations, setAllocations] = useState(INITIAL_ALLOCATIONS);
  const [auctions, setAuctions] = useState(INITIAL_AUCTIONS);
  const [friendshipRecipients, setFriendshipRecipients] = useState(
    INITIAL_FRIENDSHIP_RECIPIENTS
  );
  const [dividends, setDividends] = useState(INITIAL_DIVIDENDS);
  const [payouts, setPayouts] = useState(INITIAL_PAYOUTS);
  const [notificationQueue, setNotificationQueue] = useState(INITIAL_NOTIFICATION_QUEUE);
  const [notifications, setNotifications] = useState(INITIAL_NOTIFICATIONS);
  const [activities, setActivities] = useState(INITIAL_ACTIVITIES);
  const [auditLogs, setAuditLogs] = useState(INITIAL_AUDIT_LOGS);
  const [settings, setSettings] = useState(INITIAL_APP_SETTINGS);

  // Ref-based idempotency key store to guard against double-submit / stale closure races
  const processedIdempotencyKeysRef = useRef(
    new Set(INITIAL_TRANSACTIONS.map((t) => t.idempotencyKey).filter(Boolean))
  );
  // Mirror latest transactions/allocations/audit/settings in refs so rapid operations stay synchronous
  const transactionsRef = useRef(transactions);
  transactionsRef.current = transactions;
  const allocationsRef = useRef(allocations);
  allocationsRef.current = allocations;
  const rawSchedulesRef = useRef(rawSchedules);
  rawSchedulesRef.current = rawSchedules;
  const rawInitialRef = useRef(rawInitialObligations);
  rawInitialRef.current = rawInitialObligations;
  const auditLogsRef = useRef(auditLogs);
  auditLogsRef.current = auditLogs;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const recordAuditEvent = useCallback(
    ({
      eventType,
      category = 'system',
      entityType,
      entityId,
      action,
      reason = '',
      beforeState = null,
      afterState = null,
      relatedIds = [],
      nowIso = new Date().toISOString(),
    }) => {
      const entry = createAuditRecord({
        existingLogs: auditLogsRef.current,
        eventType,
        category,
        entityType,
        entityId,
        action,
        actor: admin.name,
        reason,
        beforeState,
        afterState,
        relatedIds,
        nowIso,
      });
      auditLogsRef.current = appendAuditRecord(auditLogsRef.current, entry);
      setAuditLogs(auditLogsRef.current);
      return entry;
    },
    [admin.name]
  );

  // Hydrate all InstallmentSchedules & InitialPaymentObligations purely from allocations
  const schedules = useMemo(
    () =>
      rawSchedules.map((sch) => {
        const hydrated = hydrateObligation(sch, allocations, APP_REFERENCE_DATE);
        return {
          ...hydrated,
          remainingAmount: hydrated.remainingBalance, // backward-compatible alias
        };
      }),
    [allocations, rawSchedules]
  );

  const initialObligations = useMemo(
    () =>
      rawInitialObligations.map((ob) => {
        const hydrated = hydrateObligation(ob, allocations, APP_REFERENCE_DATE);
        return {
          ...hydrated,
          remainingAmount: hydrated.remainingBalance,
        };
      }),
    [allocations, rawInitialObligations]
  );

  const allObligations = useMemo(
    () => [...schedules, ...initialObligations],
    [initialObligations, schedules]
  );

  const openSchedules = useMemo(
    () => schedules.filter((s) => s.remainingBalance > 0),
    [schedules]
  );

  const openObligations = useMemo(
    () => allObligations.filter((o) => o.remainingBalance > 0),
    [allObligations]
  );

  // Derived financial metrics — never hardcoded; net receipts minus reversals
  const metrics = useMemo(() => {
    const decemberNetPaise = transactions
      .filter((t) => {
        const dateStr = t.paymentDate || t.receivedAt?.slice(0, 10) || '';
        return dateStr.startsWith('2026-12');
      })
      .reduce((sum, t) => {
        if (t.transactionType === 'receipt') {
          return sum + toPaise(t.amount);
        }
        if (t.transactionType === 'reversal') {
          // Only subtract if original receipt belonged to 2026-12
          const orig = transactions.find((x) => x.id === t.reversedTransactionId);
          const origDate = orig?.paymentDate || orig?.receivedAt?.slice(0, 10) || '';
          if (origDate.startsWith('2026-12')) {
            return sum - toPaise(t.amount);
          }
        }
        return sum;
      }, 0);

    const collectedThisMonth = fromPaise(
      toPaise(DECEMBER_SEED_PRIOR_COLLECTED) + decemberNetPaise
    );
    const prevMonthCollected =
      BASELINE_ANALYTICS_HISTORY[BASELINE_ANALYTICS_HISTORY.length - 1].collected;
    const deltaPct = (
      ((collectedThisMonth - prevMonthCollected) / prevMonthCollected) *
      100
    ).toFixed(1);
    const deltaPrefix = Number(deltaPct) >= 0 ? '+' : '';

    // Open dues for current & prior cycles (December & overdue)
    const currentOpen = schedules.filter(
      (s) => s.remainingBalance > 0 && s.dueDate <= '2026-12-31'
    );
    const outstandingDues = fromPaise(
      currentOpen.reduce((sum, s) => sum + toPaise(s.remainingBalance), 0)
    );
    const overdueCount = currentOpen.filter((s) => s.status === 'overdue').length;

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
      outstandingComparison: `${currentOpen.length} open · ${overdueCount} overdue`,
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

  // Derived Member Directory Summary
  const memberMetrics = useMemo(() => {
    const activeCount = members.filter((m) => m.status === 'active').length;
    const inactiveCount = members.filter((m) => m.status === 'inactive').length;
    const multiGroupCount = members.filter((m) => {
      const groupIds = new Set(
        enrollments
          .filter((e) => e.memberId === m.id && e.status === 'active')
          .map((e) => e.groupId)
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
        throw new Error(Object.values(errors)[0]);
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

      recordAuditEvent({
        eventType: 'member.created',
        category: 'member',
        entityType: 'Member',
        entityId: newId,
        action: `Created member ${newMember.fullName}`,
        beforeState: null,
        afterState: {
          fullName: newMember.fullName,
          phone: newMember.phone,
          status: newMember.status,
        },
        nowIso,
      });

      return newMember;
    },
    [admin.name, members, recordAuditEvent]
  );

  const updateMember = useCallback(
    (memberId, form) => {
      const existing = members.find((m) => m.id === memberId);
      if (!existing) throw new Error('Member record not found.');

      const errors = validateMemberForm(form, members, memberId);
      if (Object.keys(errors).length > 0) {
        throw new Error(Object.values(errors)[0]);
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
      setRawSchedules((prev) =>
        prev.map((s) =>
          s.memberId === memberId
            ? { ...s, memberName: trimmedName, memberPhone: formattedPhone }
            : s
        )
      );
      setRawInitialObligations((prev) =>
        prev.map((o) =>
          o.memberId === memberId
            ? { ...o, memberName: trimmedName, memberPhone: formattedPhone }
            : o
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

      recordAuditEvent({
        eventType: 'member.updated',
        category: 'member',
        entityType: 'Member',
        entityId: memberId,
        action: `Updated member profile for ${trimmedName}`,
        beforeState: {
          fullName: existing.fullName,
          phone: existing.phone,
          address: existing.address,
          status: existing.status,
        },
        afterState: {
          fullName: updated.fullName,
          phone: updated.phone,
          address: updated.address,
          status: updated.status,
        },
        nowIso,
      });

      return updated;
    },
    [admin.name, members, recordAuditEvent]
  );

  const toggleMemberStatus = useCallback(
    (memberId, targetStatus) => {
      const existing = members.find((m) => m.id === memberId);
      if (!existing) throw new Error('Member record not found.');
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
          title: `${
            nextStatus === 'inactive' ? 'Member deactivated' : 'Member reactivated'
          } (${memberId})`,
          detail: `${existing.fullName} · Historical records retained`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'system',
        },
        ...prev,
      ]);

      recordAuditEvent({
        eventType: nextStatus === 'inactive' ? 'member.deactivated' : 'member.reactivated',
        category: 'member',
        entityType: 'Member',
        entityId: memberId,
        action: `${nextStatus === 'inactive' ? 'Deactivated' : 'Reactivated'} member ${existing.fullName}`,
        beforeState: { status: existing.status },
        afterState: { status: nextStatus },
        nowIso,
      });
    },
    [admin.name, members, recordAuditEvent]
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
        timezone: draft.timezone || 'Asia/Kolkata',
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

      recordAuditEvent({
        eventType: 'group.created',
        category: 'group',
        entityType: 'ChitGroup',
        entityId: newGroupId,
        action: `Created ${newGroup.type} Chit group ${newGroup.name}`,
        beforeState: null,
        afterState: {
          name: newGroup.name,
          type: newGroup.type,
          chitAmount: newGroup.chitAmount,
          memberCount: newGroup.memberCount,
          monthlyInstallment: newGroup.monthlyInstallment,
        },
        relatedIds: uniqueMemberIds,
        nowIso,
      });

      return newGroup;
    },
    [admin.name, groups, recordAuditEvent]
  );

  const updateGroup = useCallback(
    (groupId, draft) => {
      const existing = groups.find((g) => g.id === groupId);
      if (!existing) throw new Error('Chit group not found.');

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

      // Historical schedules keep their original amounts & due dates; only update display groupName
      setRawSchedules((prev) =>
        prev.map((s) => (s.groupId === groupId ? { ...s, groupName: updatedName } : s))
      );
      setRawInitialObligations((prev) =>
        prev.map((o) => (o.groupId === groupId ? { ...o, groupName: updatedName } : o))
      );
      setTransactions((prev) =>
        prev.map((t) => (t.groupId === groupId ? { ...t, groupName: updatedName } : t))
      );
      setAllocations((prev) =>
        prev.map((a) => (a.groupId === groupId ? { ...a, groupName: updatedName } : a))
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

      recordAuditEvent({
        eventType: 'group.updated',
        category: 'group',
        entityType: 'ChitGroup',
        entityId: groupId,
        action: `Updated group ${updatedName}`,
        beforeState: {
          name: existing.name,
          monthlyInstallment: existing.monthlyInstallment,
          dueDay: existing.dueDay,
          status: existing.status,
        },
        afterState: {
          name: updatedGroup.name,
          monthlyInstallment: updatedGroup.monthlyInstallment,
          dueDay: updatedGroup.dueDay,
          status: updatedGroup.status,
        },
        relatedIds: uniqueMemberIds,
        nowIso,
      });

      return updatedGroup;
    },
    [admin.name, groups, recordAuditEvent]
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

      recordAuditEvent({
        eventType: 'group.member_assigned',
        category: 'group',
        entityType: 'ChitGroup',
        entityId: groupId,
        action: `Assigned ${member.fullName} (${memberId}) to ${group.name}`,
        beforeState: { enrolledCount: currentForGroup.length },
        afterState: { enrolledCount: currentForGroup.length + 1, addedMemberId: memberId },
        relatedIds: [memberId],
        nowIso,
      });
    },
    [admin.name, enrollments, groups, members, recordAuditEvent]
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

      recordAuditEvent({
        eventType: 'group.member_removed',
        category: 'group',
        entityType: 'ChitGroup',
        entityId: groupId,
        action: `Removed ${member.fullName} (${memberId}) from ${group.name}`,
        beforeState: { memberId, status: 'enrolled' },
        afterState: { memberId, status: 'removed' },
        relatedIds: [memberId],
        nowIso,
      });
    },
    [admin.name, groups, members, recordAuditEvent]
  );

  // --- Phase 4: Schedule Generation & Future-Only Updates ---
  const generateSchedulesForGroup = useCallback(
    ({ groupId, targetCycles = [], allowInactiveOverride = false }) => {
      const group = groups.find((g) => g.id === groupId);
      if (!group) throw new Error('Chit group not found.');

      const nowIso = new Date().toISOString();
      const preview = previewInstallmentSchedules({
        group,
        enrollments,
        members,
        existingSchedules: rawSchedulesRef.current,
        targetCycles,
        referenceDate: APP_REFERENCE_DATE,
        allowInactiveOverride,
        nowIso,
      });

      if (preview.toCreate.length === 0) {
        return preview;
      }

      setRawSchedules((prev) => [...prev, ...preview.toCreate]);
      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Generated ${preview.toCreate.length} installment schedule(s)`,
          detail: `${group.name} · Skipped ${preview.skippedDuplicates} duplicate(s), ${preview.skippedInactive} inactive`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'system',
        },
        ...prev,
      ]);

      recordAuditEvent({
        eventType: 'schedules.generated',
        category: 'collection',
        entityType: 'InstallmentSchedule',
        entityId: groupId,
        action: `Generated ${preview.toCreate.length} installment schedule(s) for ${group.name}`,
        beforeState: null,
        afterState: {
          createdCount: preview.toCreate.length,
          skippedDuplicates: preview.skippedDuplicates,
          skippedInactive: preview.skippedInactive,
        },
        relatedIds: [groupId, ...preview.toCreate.map((s) => s.id)],
        nowIso,
      });

      return preview;
    },
    [admin.name, enrollments, groups, members, recordAuditEvent]
  );

  const applyFutureScheduleChanges = useCallback(
    ({ groupId, nextMonthlyInstallment, nextDueDay }) => {
      const group = groups.find((g) => g.id === groupId);
      if (!group) throw new Error('Chit group not found.');

      const result = applyFutureScheduleUpdate({
        group,
        existingSchedules: rawSchedulesRef.current,
        allocations: allocationsRef.current,
        nextMonthlyInstallment: Number(nextMonthlyInstallment),
        nextDueDay: Number(nextDueDay),
        referenceDate: APP_REFERENCE_DATE,
      });

      const nowIso = new Date().toISOString();
      setRawSchedules(result.nextSchedules);
      setGroups((prev) =>
        prev.map((g) =>
          g.id === groupId
            ? {
                ...g,
                monthlyInstallment: Math.round(Number(nextMonthlyInstallment)),
                dueDay: Number(nextDueDay),
              }
            : g
        )
      );

      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Future schedules updated (${group.name})`,
          detail: `Updated ${result.affectedCount} future schedule(s); preserved ${result.preservedCount} historical record(s)`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'system',
        },
        ...prev,
      ]);

      recordAuditEvent({
        eventType: 'schedules.future_updated',
        category: 'collection',
        entityType: 'InstallmentSchedule',
        entityId: groupId,
        action: `Updated future schedules for ${group.name}`,
        beforeState: {
          monthlyInstallment: group.monthlyInstallment,
          dueDay: group.dueDay,
        },
        afterState: {
          monthlyInstallment: Math.round(Number(nextMonthlyInstallment)),
          dueDay: Number(nextDueDay),
          affectedFutureSchedules: result.affectedCount,
          preservedHistoricalSchedules: result.preservedCount,
        },
        relatedIds: [groupId],
        nowIso,
      });

      return result;
    },
    [admin.name, groups, recordAuditEvent]
  );

  const generateInitialObligationsForGroup = useCallback(
    ({ groupId }) => {
      const group = groups.find((g) => g.id === groupId);
      if (!group) throw new Error('Chit group not found.');

      const nowIso = new Date().toISOString();
      const preview = previewInitialPaymentObligations({
        group,
        enrollments,
        members,
        existingInitialObligations: rawInitialRef.current,
        referenceDate: APP_REFERENCE_DATE,
        nowIso,
      });

      if (preview.toCreate.length > 0) {
        setRawInitialObligations((prev) => [...prev, ...preview.toCreate]);
        setActivities((prev) => [
          {
            id: `ACT-${Date.now()}`,
            title: `Generated ${preview.toCreate.length} initial payment obligation(s)`,
            detail: `${group.name} · ${group.initialPaymentConfig.accountingTreatment.replace(
              /_/g,
              ' '
            )}`,
            actor: admin.name,
            timestamp: nowIso,
            type: 'system',
          },
          ...prev,
        ]);

        recordAuditEvent({
          eventType: 'initial_obligations.generated',
          category: 'collection',
          entityType: 'InitialPaymentObligation',
          entityId: groupId,
          action: `Generated ${preview.toCreate.length} initial payment obligation(s) for ${group.name}`,
          beforeState: null,
          afterState: {
            createdCount: preview.toCreate.length,
            treatment: group.initialPaymentConfig.accountingTreatment,
          },
          relatedIds: [groupId, ...preview.toCreate.map((o) => o.id)],
          nowIso,
        });
      }

      return preview;
    },
    [admin.name, enrollments, groups, members, recordAuditEvent]
  );

  // --- Phase 4: Payment Recording (Single & Multi-Obligation) + Idempotency ---
  const recordPayment = useCallback(
    (payload) => {
      const combinedObligations = [...rawSchedulesRef.current, ...rawInitialRef.current];

      // Normalize backward-compatible Phase 2 payload ({ scheduleId, amount, ... })
      let allocationsInput = payload.allocationsInput;
      let memberId = payload.memberId;
      let memberName = payload.memberName;
      let paymentAmount = payload.paymentAmount ?? payload.amount;
      const paymentDate = payload.paymentDate || APP_REFERENCE_DATE;

      if (!allocationsInput && payload.scheduleId) {
        const target = combinedObligations.find((o) => o.id === payload.scheduleId);
        if (!target) throw new Error('Selected obligation was not found.');
        memberId = target.memberId;
        memberName = target.memberName;
        allocationsInput = [{ obligationId: target.id, amount: paymentAmount }];
      }

      const result = processPaymentTransaction({
        memberId,
        memberName,
        paymentAmount,
        paymentDate,
        paymentMethod: payload.paymentMethod,
        referenceNumber: payload.referenceNumber,
        notes: payload.notes,
        idempotencyKey: payload.idempotencyKey,
        recordedBy: admin.name,
        allocationsInput,
        existingTransactions: transactionsRef.current,
        existingAllocations: allocationsRef.current,
        obligations: combinedObligations,
        processedIdempotencyKeys: processedIdempotencyKeysRef.current,
        referenceDate: APP_REFERENCE_DATE,
        receiptPrefix: settingsRef.current.receipt.receiptPrefix,
      });

      processedIdempotencyKeysRef.current.add(result.idempotencyKey);
      transactionsRef.current = [result.transaction, ...transactionsRef.current];
      allocationsRef.current = [...result.allocations, ...allocationsRef.current];

      setTransactions(transactionsRef.current);
      setAllocations(allocationsRef.current);

      const nowIso = result.transaction.recordedAt;
      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `${
            result.transaction.status === 'completed' ? 'Payment settled' : 'Partial payment recorded'
          } (${result.transaction.receiptNumber})`,
          detail: `${result.transaction.memberName} · ${result.transaction.groupName} · ${formatCurrency(
            result.transaction.amount
          )} via ${result.transaction.paymentMethod}`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'payment',
        },
        ...prev,
      ]);

      setNotifications((prev) => [
        {
          id: `NTF-${Date.now()}`,
          title: `Payment allocated — ${result.transaction.memberName}`,
          description: `${formatCurrency(result.transaction.amount)} (${
            result.transaction.receiptNumber
          }) applied across ${result.allocations.length} obligation(s).`,
          category: 'payment',
          createdAt: nowIso,
          read: false,
        },
        ...prev,
      ]);

      recordAuditEvent({
        eventType: 'payment.recorded',
        category: 'payment',
        entityType: 'PaymentTransaction',
        entityId: result.transaction.id,
        action: `Recorded payment ${result.transaction.receiptNumber} (${formatCurrency(
          result.transaction.amount
        )})`,
        beforeState: null,
        afterState: {
          receiptNumber: result.transaction.receiptNumber,
          amount: result.transaction.amount,
          paymentMethod: result.transaction.paymentMethod,
          allocatedCount: result.allocations.length,
        },
        relatedIds: [
          result.transaction.memberId,
          result.transaction.groupId,
          ...result.allocations.map((a) => a.obligationId || a.scheduleId),
        ],
        nowIso,
      });

      return result.transaction;
    },
    [admin.name, recordAuditEvent]
  );

  // --- Phase 4: Immutable Compensating Reversal ---
  const reverseTransaction = useCallback(
    ({ transactionId, reason }) => {
      const nowIso = new Date().toISOString();
      const reversalResult = createCompensatingReversal({
        originalTransactionId: transactionId,
        reason,
        recordedBy: admin.name,
        existingTransactions: transactionsRef.current,
        existingAllocations: allocationsRef.current,
        nowIso,
      });

      transactionsRef.current = [reversalResult.reversalTransaction, ...transactionsRef.current];
      allocationsRef.current = [...reversalResult.reversalAllocations, ...allocationsRef.current];

      setTransactions(transactionsRef.current);
      setAllocations(allocationsRef.current);

      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Payment reversed (${reversalResult.reversalTransaction.reversedReceiptNumber})`,
          detail: `${reversalResult.reversalTransaction.memberName} · ${formatCurrency(
            reversalResult.reversalTransaction.amount
          )} · Reason: ${reason.trim()}`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'payment',
        },
        ...prev,
      ]);

      setNotifications((prev) => [
        {
          id: `NTF-${Date.now()}`,
          title: `Compensating reversal recorded — ${reversalResult.reversalTransaction.reversedReceiptNumber}`,
          description: `Balances recalculated for ${reversalResult.affectedObligationIds.length} obligation(s).`,
          category: 'overdue',
          createdAt: nowIso,
          read: false,
        },
        ...prev,
      ]);

      recordAuditEvent({
        eventType: 'payment.reversed',
        category: 'payment',
        entityType: 'PaymentTransaction',
        entityId: reversalResult.reversalTransaction.id,
        action: `Reversed payment ${reversalResult.reversalTransaction.reversedReceiptNumber}`,
        reason,
        beforeState: {
          originalTransactionId: transactionId,
          status: 'active',
        },
        afterState: {
          reversalTransactionId: reversalResult.reversalTransaction.id,
          reversedAmount: reversalResult.reversalTransaction.amount,
          affectedObligations: reversalResult.affectedObligationIds.length,
        },
        relatedIds: [transactionId, ...reversalResult.affectedObligationIds],
        nowIso,
      });

      return reversalResult;
    },
    [admin.name, recordAuditEvent]
  );

  const queueMockReminder = useCallback(
    ({ scheduleId, channel, message }) => {
      const target =
        schedules.find((s) => s.id === scheduleId) ||
        initialObligations.find((o) => o.id === scheduleId);
      if (!target) {
        throw new Error('Target obligation was not found.');
      }

      const member = members.find((m) => m.id === target.memberId) || {
        id: target.memberId,
        fullName: target.memberName,
        phone: target.memberPhone,
      };
      const group = groups.find((g) => g.id === target.groupId) || {
        id: target.groupId,
        name: target.groupName,
      };

      const nowIso = new Date().toISOString();
      const remaining = target.remainingBalance;
      const category = target.status === 'overdue' ? 'overdue_due' : 'upcoming_due';

      const queuedEntry = queueSimulatedNotification({
        category,
        channel,
        member,
        group,
        contextKey: `${target.id}-${Date.now()}`,
        message:
          message?.trim() ||
          `Reminder for ${target.groupName}: installment balance is due on ${target.dueDate}.`,
        existingQueue: notificationQueue,
        actor: admin.name,
        nowIso,
      });

      setNotificationQueue((prev) => [queuedEntry, ...prev]);

      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Simulated ${channel} reminder queued (${queuedEntry.id})`,
          detail: `${target.memberName} (${target.memberPhone}) · Balance ${formatCurrency(
            remaining
          )} · Mock mode only`,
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
            `Queued simulated ${channel} reminder for ${target.memberName}. Live delivery starts in Phase 9.`,
          category: 'reminder',
          createdAt: nowIso,
          read: false,
          simulated: true,
        },
        ...prev,
      ]);

      recordAuditEvent({
        eventType: 'notification.queued',
        category: 'notification',
        entityType: 'NotificationQueue',
        entityId: queuedEntry.id,
        action: `Queued simulated ${channel} reminder for ${target.memberName}`,
        beforeState: null,
        afterState: { channel, category, status: queuedEntry.status },
        relatedIds: [target.memberId, target.groupId, target.id],
        nowIso,
      });

      return queuedEntry;
    },
    [admin.name, groups, initialObligations, members, notificationQueue, recordAuditEvent, schedules]
  );

  // --- Phase 5: Auctions, Eligibility, Dividends, Recipients, Payouts & Notification Center ---
  const createAuctionCycle = useCallback(
    ({ groupId, cycleNumber, auctionDate, notes }) => {
      const group = groups.find((g) => g.id === groupId);
      const nowIso = new Date().toISOString();
      const created = createAuctionCycleRecord({
        group,
        cycleNumber,
        auctionDate,
        notes,
        existingAuctions: auctions,
        nowIso,
      });

      setAuctions((prev) => [created, ...prev]);
      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Auction cycle created (${created.id})`,
          detail: `${group.name} · Cycle ${created.cycleNumber} scheduled for ${created.auctionDate}`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'system',
        },
        ...prev,
      ]);
      recordAuditEvent({
        eventType: 'auction.created',
        category: 'auction',
        entityType: 'AuctionCycle',
        entityId: created.id,
        action: `Scheduled auction cycle ${created.cycleNumber} for ${group.name}`,
        beforeState: null,
        afterState: {
          groupId: created.groupId,
          cycleNumber: created.cycleNumber,
          auctionDate: created.auctionDate,
          status: created.status,
        },
        relatedIds: [created.groupId],
        nowIso,
      });
      return created;
    },
    [admin.name, auctions, groups, recordAuditEvent]
  );

  const updateAuctionDraft = useCallback(
    (auctionId, { auctionDate, status, notes }) => {
      const existing = auctions.find((a) => a.id === auctionId);
      if (!existing) throw new Error('Auction record not found.');
      if (existing.status === 'completed') {
        throw new Error('Completed auctions cannot be silently edited. Use traceable correction.');
      }

      const nextStatus = status || existing.status;
      const nowIso = new Date().toISOString();
      const updated = {
        ...existing,
        auctionDate: auctionDate || existing.auctionDate,
        status: nextStatus,
        notes: notes !== undefined ? String(notes).trim() : existing.notes,
      };

      setAuctions((prev) => prev.map((a) => (a.id === auctionId ? updated : a)));
      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Auction ${auctionId} updated (${nextStatus})`,
          detail: `${existing.groupName} · Cycle ${existing.cycleNumber}`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'system',
        },
        ...prev,
      ]);
      recordAuditEvent({
        eventType: 'auction.draft_updated',
        category: 'auction',
        entityType: 'AuctionCycle',
        entityId: auctionId,
        action: `Updated draft auction ${auctionId}`,
        beforeState: { status: existing.status, auctionDate: existing.auctionDate },
        afterState: { status: nextStatus, auctionDate: updated.auctionDate },
        relatedIds: [existing.groupId],
        nowIso,
      });
      return updated;
    },
    [admin.name, auctions, recordAuditEvent]
  );

  const confirmAuctionResult = useCallback(
    ({
      auctionId,
      winnerId,
      winningBidDiscount,
      deductions = 0,
      adjustments = 0,
      customRecipientCount = null,
      exceptions = {},
      notes = '',
      autoGenerateRecords = true,
    }) => {
      const auction = auctions.find((a) => a.id === auctionId);
      if (!auction) throw new Error('Auction cycle not found.');
      const group = groups.find((g) => g.id === auction.groupId);
      const winnerMember = members.find((m) => m.id === winnerId);

      const eligibilityList = evaluateAuctionEligibility({
        group,
        cycleNumber: auction.cycleNumber,
        members,
        enrollments,
        auctions,
        schedules,
        exceptions,
      });
      const eligibilityEntry = eligibilityList.find((e) => e.memberId === winnerId);
      const priorPrizedCount = auctions.filter(
        (a) =>
          a.groupId === group.id &&
          a.status === 'completed' &&
          Number(a.cycleNumber) !== Number(auction.cycleNumber)
      ).length;

      const nowIso = new Date().toISOString();
      const finalized = finalizeAuctionRecord({
        auction,
        group,
        winnerMember,
        eligibilityEntry,
        winningBidDiscount,
        deductions,
        adjustments,
        priorPrizedCount,
        customRecipientCount,
        notes,
        confirmedBy: admin.name,
        nowIso,
      });

      setAuctions((prev) => prev.map((a) => (a.id === auctionId ? finalized : a)));

      let generatedDividend = null;
      let generatedPayout = null;

      if (autoGenerateRecords) {
        const hasDiv = dividends.some(
          (d) =>
            d.auctionId === finalized.id ||
            (d.groupId === finalized.groupId && d.cycleNumber === finalized.cycleNumber)
        );
        if (!hasDiv) {
          generatedDividend = generateDividendRecord({
            auction: finalized,
            existingDividends: dividends,
            nowIso,
          });
          setDividends((prev) => [generatedDividend, ...prev]);
        }

        const hasPayout = payouts.some(
          (p) =>
            p.groupId === finalized.groupId &&
            p.cycleNumber === finalized.cycleNumber &&
            p.status !== 'failed'
        );
        if (!hasPayout) {
          generatedPayout = generatePayoutFromSource({
            sourceType: 'auction',
            sourceRecord: finalized,
            existingPayouts: payouts,
            createdBy: admin.name,
            nowIso,
          });
          setPayouts((prev) => [generatedPayout, ...prev]);
        }
      }

      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Auction confirmed (${finalized.id})`,
          detail: `${finalized.groupName} Cycle ${finalized.cycleNumber} · Winner: ${
            finalized.winnerName
          } · Discount ${formatCurrency(finalized.winningBidDiscount)}`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'payout',
        },
        ...prev,
      ]);

      recordAuditEvent({
        eventType: 'auction.confirmed',
        category: 'auction',
        entityType: 'AuctionCycle',
        entityId: finalized.id,
        action: `Confirmed auction ${finalized.groupName} Cycle ${finalized.cycleNumber}`,
        beforeState: { status: auction.status },
        afterState: {
          status: finalized.status,
          winnerId: finalized.winnerId,
          winnerName: finalized.winnerName,
          winningBidDiscount: finalized.winningBidDiscount,
          dividendPool: finalized.dividendPool,
        },
        relatedIds: [
          finalized.groupId,
          finalized.winnerId,
          generatedDividend?.id,
          generatedPayout?.id,
        ],
        nowIso,
      });

      return { auction: finalized, dividend: generatedDividend, payout: generatedPayout };
    },
    [admin.name, auctions, dividends, enrollments, groups, members, payouts, recordAuditEvent, schedules]
  );

  const correctCompletedAuction = useCallback(
    ({ auctionId, winnerId, winningBidDiscount, deductions = 0, adjustments = 0, reason }) => {
      const auction = auctions.find((a) => a.id === auctionId);
      if (!auction) throw new Error('Auction not found.');
      const group = groups.find((g) => g.id === auction.groupId);
      const winnerMember = members.find((m) => m.id === winnerId);
      const priorPrizedCount = auctions.filter(
        (a) =>
          a.groupId === group.id &&
          a.status === 'completed' &&
          Number(a.cycleNumber) !== Number(auction.cycleNumber)
      ).length;

      const nowIso = new Date().toISOString();
      const linkedPayout = payouts.find(
        (p) =>
          p.groupId === auction.groupId &&
          Number(p.cycleNumber) === Number(auction.cycleNumber) &&
          p.status !== 'failed'
      );
      if (linkedPayout && (linkedPayout.status === 'approved' || linkedPayout.status === 'disbursed')) {
        throw new Error(
          `Cannot apply auction correction after payout ${linkedPayout.id} is ${linkedPayout.status}.`
        );
      }

      const corrected = applyAuctionCorrectionRecord({
        auction,
        group,
        winnerMember,
        winningBidDiscount,
        deductions,
        adjustments,
        priorPrizedCount,
        reason,
        correctedBy: admin.name,
        nowIso,
      });

      setAuctions((prev) => prev.map((a) => (a.id === auctionId ? corrected : a)));

      // Synchronize linked unconfirmed dividend & pending payout if present
      if (corrected.calculationSnapshot) {
        const snap = corrected.calculationSnapshot;
        setDividends((prev) =>
          prev.map((d) =>
            d.auctionId === corrected.id && d.allocationStatus === 'pending_review'
              ? {
                  ...d,
                  dividendPool: snap.outputs.netDividendPool,
                  eligibleMemberCount: snap.inputs.recipientCount,
                  dividendPerMember: snap.outputs.dividendPerMember,
                  totalDistributed: snap.outputs.totalDistributed,
                  unallocatedRemainder: snap.outputs.unallocatedRemainder,
                  calculationSnapshot: snap,
                }
              : d
          )
        );
        setPayouts((prev) =>
          prev.map((p) =>
            p.sourceId === corrected.id && p.status === 'pending'
              ? {
                  ...p,
                  recipientId: corrected.winnerId,
                  recipientName: corrected.winnerName,
                  commissionAndDeductions:
                    snap.inputs.winningBidDiscount + snap.inputs.deductions,
                  amount: snap.outputs.netPayableAmount,
                  netPayableAmount: snap.outputs.netPayableAmount,
                  attemptHistory: [
                    {
                      id: `PA-${Date.now()}`,
                      status: 'pending',
                      note: `Synchronized with auction correction on ${corrected.id}: ${reason.trim()}`,
                      actor: admin.name,
                      timestamp: nowIso,
                    },
                    ...(p.attemptHistory || []),
                  ],
                }
              : p
          )
        );
      }
      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Traceable auction correction (${corrected.id})`,
          detail: `${corrected.groupName} Cycle ${corrected.cycleNumber} · Reason: ${reason.trim()}`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'system',
        },
        ...prev,
      ]);
      recordAuditEvent({
        eventType: 'auction.corrected',
        category: 'auction',
        entityType: 'AuctionCycle',
        entityId: corrected.id,
        action: `Applied traceable auction correction to ${corrected.id}`,
        reason,
        beforeState: {
          winnerId: auction.winnerId,
          winningBidDiscount: auction.winningBidDiscount,
          dividendPool: auction.dividendPool,
        },
        afterState: {
          winnerId: corrected.winnerId,
          winningBidDiscount: corrected.winningBidDiscount,
          dividendPool: corrected.dividendPool,
        },
        relatedIds: [corrected.groupId, corrected.winnerId],
        nowIso,
      });
      return corrected;
    },
    [admin.name, auctions, groups, members, payouts, recordAuditEvent]
  );

  const generateDividendForAuction = useCallback(
    (auctionId) => {
      const auction = auctions.find((a) => a.id === auctionId);
      const nowIso = new Date().toISOString();
      const div = generateDividendRecord({
        auction,
        existingDividends: dividends,
        nowIso,
      });
      setDividends((prev) => [div, ...prev]);
      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Dividend record generated (${div.id})`,
          detail: `${div.groupName} Cycle ${div.cycleNumber} · ${formatCurrency(
            div.dividendPerMember
          )} per member`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'system',
        },
        ...prev,
      ]);
      recordAuditEvent({
        eventType: 'dividend.generated',
        category: 'dividend',
        entityType: 'DividendAllocation',
        entityId: div.id,
        action: `Generated dividend allocation ${div.id} (${div.groupName} Cycle ${div.cycleNumber})`,
        beforeState: null,
        afterState: {
          allocationStatus: div.allocationStatus,
          dividendPool: div.dividendPool,
          dividendPerMember: div.dividendPerMember,
        },
        relatedIds: [div.groupId, div.auctionId],
        nowIso,
      });
      return div;
    },
    [admin.name, auctions, dividends, recordAuditEvent]
  );

  const confirmDividendRecord = useCallback(
    (dividendId) => {
      const target = dividends.find((d) => d.id === dividendId);
      if (!target) throw new Error('Dividend record not found.');
      if (target.allocationStatus === 'confirmed') return target;

      const nowIso = new Date().toISOString();
      const updated = {
        ...target,
        allocationStatus: 'confirmed',
        confirmedBy: admin.name,
        confirmedAt: nowIso,
      };
      setDividends((prev) => prev.map((d) => (d.id === dividendId ? updated : d)));
      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Dividend confirmed (${updated.id})`,
          detail: `${updated.groupName} Cycle ${updated.cycleNumber} · Pool ${formatCurrency(
            updated.dividendPool
          )}`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'system',
        },
        ...prev,
      ]);
      recordAuditEvent({
        eventType: 'dividend.confirmed',
        category: 'dividend',
        entityType: 'DividendAllocation',
        entityId: updated.id,
        action: `Confirmed dividend allocation ${updated.id}`,
        beforeState: { allocationStatus: target.allocationStatus },
        afterState: {
          allocationStatus: 'confirmed',
          dividendPerMember: updated.dividendPerMember,
          dividendPool: updated.dividendPool,
        },
        relatedIds: [updated.groupId, updated.auctionId],
        nowIso,
      });
      return updated;
    },
    [admin.name, dividends, recordAuditEvent]
  );

  const assignFriendshipRecipient = useCallback(
    ({ groupId, cycleNumber, memberId, scheduledDate, notes, autoGeneratePayout = true }) => {
      const group = groups.find((g) => g.id === groupId);
      const member = members.find((m) => m.id === memberId);
      const nowIso = new Date().toISOString();

      const rec = assignFriendshipRecipientRecord({
        group,
        cycleNumber,
        member,
        scheduledDate,
        existingRecipients: friendshipRecipients,
        notes,
        assignedBy: admin.name,
        nowIso,
      });

      setFriendshipRecipients((prev) => [rec, ...prev]);

      if (autoGeneratePayout) {
        const hasPayout = payouts.some(
          (p) =>
            p.groupId === rec.groupId &&
            p.cycleNumber === rec.cycleNumber &&
            p.status !== 'failed'
        );
        if (!hasPayout) {
          const newPayout = generatePayoutFromSource({
            sourceType: 'friendship',
            sourceRecord: rec,
            existingPayouts: payouts,
            createdBy: admin.name,
            nowIso,
          });
          setPayouts((prev) => [newPayout, ...prev]);
        }
      }

      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Friendship recipient assigned (${rec.id})`,
          detail: `${rec.groupName} Cycle ${rec.cycleNumber} · ${rec.recipientName}`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'payout',
        },
        ...prev,
      ]);
      recordAuditEvent({
        eventType: 'recipient.assigned',
        category: 'auction',
        entityType: 'FriendshipRecipient',
        entityId: rec.id,
        action: `Designated ${rec.recipientName} as Cycle ${rec.cycleNumber} recipient`,
        beforeState: null,
        afterState: {
          groupId: rec.groupId,
          cycleNumber: rec.cycleNumber,
          recipientId: rec.recipientId,
          recipientName: rec.recipientName,
        },
        relatedIds: [rec.groupId, rec.recipientId],
        nowIso,
      });
      return rec;
    },
    [admin.name, friendshipRecipients, groups, members, payouts, recordAuditEvent]
  );

  const changeFriendshipRecipient = useCallback(
    ({ recipientRecordId, newMemberId, reason }) => {
      const existing = friendshipRecipients.find((r) => r.id === recipientRecordId);
      const newMember = members.find((m) => m.id === newMemberId);
      const nowIso = new Date().toISOString();

      const linkedPayout = existing
        ? payouts.find(
            (p) =>
              p.groupId === existing.groupId &&
              Number(p.cycleNumber) === Number(existing.cycleNumber) &&
              p.status !== 'failed'
          )
        : null;
      if (linkedPayout && (linkedPayout.status === 'approved' || linkedPayout.status === 'disbursed')) {
        throw new Error(
          `Cannot change recipient after payout ${linkedPayout.id} is ${linkedPayout.status}.`
        );
      }

      const updated = updateFriendshipRecipientRecord({
        recipientRecord: existing,
        newMember,
        reason,
        existingRecipients: friendshipRecipients,
        updatedBy: admin.name,
        nowIso,
      });

      setFriendshipRecipients((prev) =>
        prev.map((r) => (r.id === recipientRecordId ? updated : r))
      );

      // Keep linked Pending payout synchronized with authorized recipient change
      setPayouts((prev) =>
        prev.map((p) =>
          p.sourceType === 'friendship' &&
          p.sourceId === updated.id &&
          p.status === 'pending'
            ? {
                ...p,
                recipientId: updated.recipientId,
                recipientName: updated.recipientName,
                attemptHistory: [
                  {
                    id: `PA-${Date.now()}`,
                    status: 'pending',
                    note: `Recipient updated to ${updated.recipientName} (${reason.trim()})`,
                    actor: admin.name,
                    timestamp: nowIso,
                  },
                  ...(p.attemptHistory || []),
                ],
              }
            : p
        )
      );
      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Recipient changed (${updated.id})`,
          detail: `${updated.groupName} Cycle ${updated.cycleNumber} → ${updated.recipientName} (${reason.trim()})`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'system',
        },
        ...prev,
      ]);
      recordAuditEvent({
        eventType: 'recipient.changed',
        category: 'auction',
        entityType: 'FriendshipRecipient',
        entityId: updated.id,
        action: `Changed Friendship recipient for ${updated.groupName} Cycle ${updated.cycleNumber}`,
        reason,
        beforeState: {
          recipientId: existing?.recipientId,
          recipientName: existing?.recipientName,
        },
        afterState: {
          recipientId: updated.recipientId,
          recipientName: updated.recipientName,
        },
        relatedIds: [updated.groupId, updated.recipientId],
        nowIso,
      });
      return updated;
    },
    [admin.name, friendshipRecipients, members, payouts, recordAuditEvent]
  );

  const generatePayout = useCallback(
    ({ sourceType, sourceId, dueDate }) => {
      const sourceRecord =
        sourceType === 'auction'
          ? auctions.find((a) => a.id === sourceId)
          : friendshipRecipients.find((r) => r.id === sourceId);
      const nowIso = new Date().toISOString();
      const created = generatePayoutFromSource({
        sourceType,
        sourceRecord,
        dueDate,
        existingPayouts: payouts,
        createdBy: admin.name,
        nowIso,
      });

      setPayouts((prev) => [created, ...prev]);
      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Payout generated (${created.id})`,
          detail: `${created.recipientName} · ${created.groupName} · ${formatCurrency(
            created.netPayableAmount
          )} (Pending)`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'payout',
        },
        ...prev,
      ]);
      recordAuditEvent({
        eventType: 'payout.generated',
        category: 'payout',
        entityType: 'PayoutRecord',
        entityId: created.id,
        action: `Generated payout ${created.id} for ${created.recipientName}`,
        beforeState: null,
        afterState: {
          status: created.status,
          netPayableAmount: created.netPayableAmount,
          sourceType,
          sourceId,
        },
        relatedIds: [created.groupId, created.recipientId, sourceId],
        nowIso,
      });
      return created;
    },
    [admin.name, auctions, friendshipRecipients, payouts, recordAuditEvent]
  );

  const approvePayout = useCallback(
    (payoutId) => {
      const target = payouts.find((p) => p.id === payoutId);
      const nowIso = new Date().toISOString();
      const updated = approvePayoutRecord({
        payout: target,
        approvedBy: admin.name,
        nowIso,
      });
      setPayouts((prev) => prev.map((p) => (p.id === payoutId ? updated : p)));
      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Payout approved (${updated.id})`,
          detail: `${updated.recipientName} · ${formatCurrency(updated.netPayableAmount)}`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'payout',
        },
        ...prev,
      ]);
      recordAuditEvent({
        eventType: 'payout.approved',
        category: 'payout',
        entityType: 'PayoutRecord',
        entityId: updated.id,
        action: `Approved payout ${updated.id} for ${updated.recipientName}`,
        beforeState: { status: target?.status },
        afterState: { status: 'approved', netPayableAmount: updated.netPayableAmount },
        relatedIds: [updated.groupId, updated.recipientId, updated.sourceId],
        nowIso,
      });
      return updated;
    },
    [admin.name, payouts, recordAuditEvent]
  );

  const disbursePayout = useCallback(
    ({ payoutId, paymentMethod, referenceNumber, payoutDate, notes }) => {
      const target = payouts.find((p) => p.id === payoutId);
      const nowIso = new Date().toISOString();
      const updated = confirmPayoutDisbursement({
        payout: target,
        paymentMethod,
        referenceNumber,
        payoutDate,
        notes,
        confirmedBy: admin.name,
        nowIso,
      });
      setPayouts((prev) => prev.map((p) => (p.id === payoutId ? updated : p)));
      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Payout disbursed (${updated.id})`,
          detail: `${updated.recipientName} · ${formatCurrency(updated.netPayableAmount)} via ${
            updated.paymentMethod
          } (${updated.referenceNumber})`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'payout',
        },
        ...prev,
      ]);
      recordAuditEvent({
        eventType: 'payout.disbursed',
        category: 'payout',
        entityType: 'PayoutRecord',
        entityId: updated.id,
        action: `Confirmed payout disbursement ${updated.id}`,
        beforeState: { status: target?.status },
        afterState: {
          status: 'disbursed',
          paymentMethod: updated.paymentMethod,
          referenceNumber: updated.referenceNumber,
          payoutDate: updated.payoutDate,
          netPayableAmount: updated.netPayableAmount,
        },
        relatedIds: [updated.groupId, updated.recipientId, updated.sourceId],
        nowIso,
      });
      return updated;
    },
    [admin.name, payouts, recordAuditEvent]
  );

  const failPayout = useCallback(
    ({ payoutId, failureReason }) => {
      const target = payouts.find((p) => p.id === payoutId);
      const nowIso = new Date().toISOString();
      const updated = markPayoutFailedRecord({
        payout: target,
        failureReason,
        actor: admin.name,
        nowIso,
      });
      setPayouts((prev) => prev.map((p) => (p.id === payoutId ? updated : p)));
      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Payout marked failed (${updated.id})`,
          detail: `${updated.recipientName} · ${failureReason.trim()}`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'payout',
        },
        ...prev,
      ]);
      recordAuditEvent({
        eventType: 'payout.failed',
        category: 'payout',
        entityType: 'PayoutRecord',
        entityId: updated.id,
        action: `Marked payout ${updated.id} failed`,
        reason: failureReason,
        beforeState: { status: target?.status },
        afterState: { status: 'failed' },
        relatedIds: [updated.groupId, updated.recipientId],
        nowIso,
      });
      return updated;
    },
    [admin.name, payouts, recordAuditEvent]
  );

  const retryPayout = useCallback(
    (payoutId) => {
      const target = payouts.find((p) => p.id === payoutId);
      const nowIso = new Date().toISOString();
      const updated = retryFailedPayoutRecord({
        payout: target,
        actor: admin.name,
        nowIso,
      });
      setPayouts((prev) => prev.map((p) => (p.id === payoutId ? updated : p)));
      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Failed payout re-queued (${updated.id})`,
          detail: `${updated.recipientName} · Returned to Pending for approval`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'payout',
        },
        ...prev,
      ]);
      recordAuditEvent({
        eventType: 'payout.retried',
        category: 'payout',
        entityType: 'PayoutRecord',
        entityId: updated.id,
        action: `Re-queued failed payout ${updated.id}`,
        beforeState: { status: 'failed' },
        afterState: { status: updated.status },
        relatedIds: [updated.groupId, updated.recipientId],
        nowIso,
      });
      return updated;
    },
    [admin.name, payouts, recordAuditEvent]
  );

  const queueNotification = useCallback(
    ({ category, channel, memberId, groupId, contextKey, message }) => {
      const member = members.find((m) => m.id === memberId);
      const group = groups.find((g) => g.id === groupId) || null;
      const nowIso = new Date().toISOString();
      const entry = queueSimulatedNotification({
        category,
        channel,
        member,
        group,
        contextKey,
        message,
        existingQueue: notificationQueue,
        actor: admin.name,
        nowIso,
      });

      setNotificationQueue((prev) => [entry, ...prev]);
      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Simulated ${channel} queued (${entry.id})`,
          detail: `${entry.recipientName} · ${entry.groupName} (Mock mode)`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'reminder',
        },
        ...prev,
      ]);
      recordAuditEvent({
        eventType: 'notification.queued',
        category: 'notification',
        entityType: 'NotificationQueue',
        entityId: entry.id,
        action: `Queued simulated ${channel} notification (${category})`,
        beforeState: null,
        afterState: { channel, category, status: entry.status },
        relatedIds: [entry.recipientId, entry.groupId],
        nowIso,
      });
      return entry;
    },
    [admin.name, groups, members, notificationQueue, recordAuditEvent]
  );

  const simulateNotificationState = useCallback(
    ({ notificationId, targetStatus, failureReason }) => {
      const target = notificationQueue.find((n) => n.id === notificationId);
      const nowIso = new Date().toISOString();
      const updated = advanceSimulatedNotification({
        notification: target,
        targetStatus,
        failureReason,
        actor: 'Mock Queue Simulator',
        nowIso,
      });
      setNotificationQueue((prev) =>
        prev.map((n) => (n.id === notificationId ? updated : n))
      );
      return updated;
    },
    [notificationQueue]
  );

  const retryNotification = useCallback(
    (notificationId) => {
      const target = notificationQueue.find((n) => n.id === notificationId);
      const nowIso = new Date().toISOString();
      const updated = retryFailedNotification({
        notification: target,
        actor: admin.name,
        nowIso,
      });
      setNotificationQueue((prev) =>
        prev.map((n) => (n.id === notificationId ? updated : n))
      );
      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Notification retry queued (${updated.id})`,
          detail: `${updated.recipientName} · Attempt #${updated.retryCount} (Mock mode)`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'reminder',
        },
        ...prev,
      ]);
      recordAuditEvent({
        eventType: 'notification.retried',
        category: 'notification',
        entityType: 'NotificationQueue',
        entityId: updated.id,
        action: `Retried failed notification ${updated.id}`,
        beforeState: { status: target?.status, retryCount: target?.retryCount },
        afterState: { status: updated.status, retryCount: updated.retryCount },
        relatedIds: [updated.recipientId, updated.groupId],
        nowIso,
      });
      return updated;
    },
    [admin.name, notificationQueue, recordAuditEvent]
  );

  const cancelNotification = useCallback(
    ({ notificationId, reason }) => {
      const target = notificationQueue.find((n) => n.id === notificationId);
      const nowIso = new Date().toISOString();
      const updated = cancelQueuedNotification({
        notification: target,
        reason,
        actor: admin.name,
        nowIso,
      });
      setNotificationQueue((prev) =>
        prev.map((n) => (n.id === notificationId ? updated : n))
      );
      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Notification cancelled (${updated.id})`,
          detail: `${updated.recipientName} · ${reason || 'Cancelled by organizer'}`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'reminder',
        },
        ...prev,
      ]);
      recordAuditEvent({
        eventType: 'notification.cancelled',
        category: 'notification',
        entityType: 'NotificationQueue',
        entityId: updated.id,
        action: `Cancelled queued notification ${updated.id}`,
        reason: reason || 'Cancelled by organizer',
        beforeState: { status: target?.status },
        afterState: { status: 'cancelled' },
        relatedIds: [updated.recipientId, updated.groupId],
        nowIso,
      });
      return updated;
    },
    [admin.name, notificationQueue, recordAuditEvent]
  );

  // --- Phase 6: Application Settings & Live Cross-Entity Reconciliation ---
  const updateSettings = useCallback(
    (nextSettings) => {
      const errs = validateSettings(nextSettings);
      if (Object.keys(errs).length > 0) {
        const err = new Error(Object.values(errs)[0]);
        err.validationErrors = errs;
        throw err;
      }

      const prevSettings = settingsRef.current;
      const cleanNext = {
        organization: { ...prevSettings.organization, ...(nextSettings.organization || {}) },
        financial: { ...prevSettings.financial, ...(nextSettings.financial || {}) },
        receipt: {
          ...prevSettings.receipt,
          ...(nextSettings.receipt || {}),
          receiptPrefix: String(
            nextSettings?.receipt?.receiptPrefix || prevSettings.receipt.receiptPrefix
          )
            .trim()
            .toUpperCase(),
        },
        notifications: { ...prevSettings.notifications, ...(nextSettings.notifications || {}) },
        preferences: { ...prevSettings.preferences, ...(nextSettings.preferences || {}) },
      };

      const nowIso = new Date().toISOString();
      settingsRef.current = cleanNext;
      setSettings(cleanNext);

      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: 'Application settings updated',
          detail: `${cleanNext.organization.organizationName} · Timezone ${cleanNext.financial.applicationTimezone} · Prefix ${cleanNext.receipt.receiptPrefix}`,
          actor: admin.name,
          timestamp: nowIso,
          type: 'system',
        },
        ...prev,
      ]);

      recordAuditEvent({
        eventType: 'settings.updated',
        category: 'settings',
        entityType: 'ApplicationSettings',
        entityId: 'SETTINGS-GLOBAL',
        action: 'Updated application settings',
        beforeState: {
          organizationName: prevSettings.organization.organizationName,
          applicationTimezone: prevSettings.financial.applicationTimezone,
          dateDisplayFormat: prevSettings.financial.dateDisplayFormat,
          receiptPrefix: prevSettings.receipt.receiptPrefix,
          tablePageSize: prevSettings.preferences.tablePageSize,
        },
        afterState: {
          organizationName: cleanNext.organization.organizationName,
          applicationTimezone: cleanNext.financial.applicationTimezone,
          dateDisplayFormat: cleanNext.financial.dateDisplayFormat,
          receiptPrefix: cleanNext.receipt.receiptPrefix,
          tablePageSize: cleanNext.preferences.tablePageSize,
        },
        nowIso,
      });

      return cleanNext;
    },
    [admin.name, recordAuditEvent]
  );

  const reconciliation = useMemo(
    () =>
      runFinancialReconciliation({
        members,
        groups,
        schedules,
        initialObligations,
        transactions,
        allocations,
        auctions,
        friendshipRecipients,
        dividends,
        payouts,
        notificationQueue,
        auditLogs,
        referenceDate: APP_REFERENCE_DATE,
      }),
    [
      allocations,
      auctions,
      auditLogs,
      dividends,
      friendshipRecipients,
      groups,
      initialObligations,
      members,
      notificationQueue,
      payouts,
      schedules,
      transactions,
    ]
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

  const isReversed = useCallback(
    (transactionId) => Boolean(getReversalForTransaction(transactionId, transactions)),
    [transactions]
  );

  const value = useMemo(
    () => ({
      referenceDate: APP_REFERENCE_DATE,
      admin,
      members,
      memberMetrics,
      groups,
      enrollments,
      schedules,
      initialObligations,
      allObligations,
      openSchedules,
      openObligations,
      transactions,
      allocations,
      auctions,
      friendshipRecipients,
      dividends,
      payouts,
      notificationQueue,
      analyticsSeries,
      metrics,
      notifications,
      unreadNotificationCount,
      activities,
      auditLogs,
      settings,
      reconciliation,
      createMember,
      updateMember,
      toggleMemberStatus,
      createGroup,
      updateGroup,
      assignMemberToGroup,
      removeMemberFromGroup,
      generateSchedulesForGroup,
      applyFutureScheduleChanges,
      generateInitialObligationsForGroup,
      recordPayment,
      reverseTransaction,
      isReversed,
      createAuctionCycle,
      updateAuctionDraft,
      confirmAuctionResult,
      correctCompletedAuction,
      generateDividendForAuction,
      confirmDividendRecord,
      assignFriendshipRecipient,
      changeFriendshipRecipient,
      generatePayout,
      approvePayout,
      disbursePayout,
      failPayout,
      retryPayout,
      queueNotification,
      simulateNotificationState,
      retryNotification,
      cancelNotification,
      queueMockReminder,
      markNotificationRead,
      markAllNotificationsRead,
      updateSettings,
    }),
    [
      activities,
      auditLogs,
      admin,
      allObligations,
      allocations,
      analyticsSeries,
      applyFutureScheduleChanges,
      approvePayout,
      assignFriendshipRecipient,
      assignMemberToGroup,
      auctions,
      cancelNotification,
      changeFriendshipRecipient,
      confirmAuctionResult,
      confirmDividendRecord,
      correctCompletedAuction,
      createAuctionCycle,
      createGroup,
      createMember,
      disbursePayout,
      dividends,
      enrollments,
      failPayout,
      friendshipRecipients,
      generateDividendForAuction,
      generateInitialObligationsForGroup,
      generatePayout,
      generateSchedulesForGroup,
      groups,
      initialObligations,
      isReversed,
      markAllNotificationsRead,
      markNotificationRead,
      memberMetrics,
      members,
      metrics,
      notificationQueue,
      notifications,
      openObligations,
      openSchedules,
      payouts,
      queueMockReminder,
      queueNotification,
      reconciliation,
      recordPayment,
      removeMemberFromGroup,
      retryNotification,
      retryPayout,
      reverseTransaction,
      schedules,
      settings,
      simulateNotificationState,
      toggleMemberStatus,
      transactions,
      unreadNotificationCount,
      updateAuctionDraft,
      updateGroup,
      updateMember,
      updateSettings,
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
