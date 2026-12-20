import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import {
  APP_REFERENCE_DATE,
  BASELINE_ANALYTICS_HISTORY,
  DECEMBER_EXPECTED_TOTAL,
  DECEMBER_SEED_PRIOR_COLLECTED,
  INITIAL_ACTIVITIES,
  INITIAL_ADMIN_PROFILE,
  INITIAL_ALLOCATIONS,
  INITIAL_ENROLLMENTS,
  INITIAL_GROUPS,
  INITIAL_INITIAL_OBLIGATIONS,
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
  const [payouts] = useState(INITIAL_PAYOUTS);
  const [notifications, setNotifications] = useState(INITIAL_NOTIFICATIONS);
  const [activities, setActivities] = useState(INITIAL_ACTIVITIES);

  // Ref-based idempotency key store to guard against double-submit / stale closure races
  const processedIdempotencyKeysRef = useRef(
    new Set(INITIAL_TRANSACTIONS.map((t) => t.idempotencyKey).filter(Boolean))
  );
  // Mirror latest transactions/allocations in refs so rapid double-clicks cannot bypass invariants
  const transactionsRef = useRef(transactions);
  transactionsRef.current = transactions;
  const allocationsRef = useRef(allocations);
  allocationsRef.current = allocations;
  const rawSchedulesRef = useRef(rawSchedules);
  rawSchedulesRef.current = rawSchedules;
  const rawInitialRef = useRef(rawInitialObligations);
  rawInitialRef.current = rawInitialObligations;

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

      return newMember;
    },
    [admin.name, members]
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

      return updated;
    },
    [admin.name, members]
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

      return newGroup;
    },
    [admin.name, groups]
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

      return updatedGroup;
    },
    [admin.name, groups]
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

      return preview;
    },
    [admin.name, enrollments, groups, members]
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

      return result;
    },
    [admin.name, groups]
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
      }

      return preview;
    },
    [admin.name, enrollments, groups, members]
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

      return result.transaction;
    },
    [admin.name]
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

      return reversalResult;
    },
    [admin.name]
  );

  const queueMockReminder = useCallback(
    ({ scheduleId, channel, message }) => {
      const target =
        schedules.find((s) => s.id === scheduleId) ||
        initialObligations.find((o) => o.id === scheduleId);
      if (!target) {
        throw new Error('Target obligation was not found.');
      }

      const nowIso = new Date().toISOString();
      const remaining = target.remainingBalance;

      setActivities((prev) => [
        {
          id: `ACT-${Date.now()}`,
          title: `Simulated ${channel} reminder logged`,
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
            `Queued simulated ${channel} reminder for ${target.memberName} (${formatCurrency(
              remaining
            )} due). Live delivery starts in Phase 9.`,
          category: 'reminder',
          createdAt: nowIso,
          read: false,
          simulated: true,
        },
        ...prev,
      ]);
    },
    [admin.name, initialObligations, schedules]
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
      generateSchedulesForGroup,
      applyFutureScheduleChanges,
      generateInitialObligationsForGroup,
      recordPayment,
      reverseTransaction,
      isReversed,
      queueMockReminder,
      markNotificationRead,
      markAllNotificationsRead,
    }),
    [
      activities,
      admin,
      allObligations,
      allocations,
      analyticsSeries,
      applyFutureScheduleChanges,
      assignMemberToGroup,
      createGroup,
      createMember,
      enrollments,
      generateInitialObligationsForGroup,
      generateSchedulesForGroup,
      groups,
      initialObligations,
      isReversed,
      markAllNotificationsRead,
      markNotificationRead,
      memberMetrics,
      members,
      metrics,
      notifications,
      openObligations,
      openSchedules,
      payouts,
      queueMockReminder,
      recordPayment,
      removeMemberFromGroup,
      reverseTransaction,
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
