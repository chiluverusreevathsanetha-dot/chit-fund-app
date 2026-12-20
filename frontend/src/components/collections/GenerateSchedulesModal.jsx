import { useEffect, useMemo, useState } from 'react';
import { CalendarPlus, Info, ShieldCheck } from 'lucide-react';
import { Button, Input, Modal, Select, useToast } from '../ui';
import {
  previewFutureScheduleUpdate,
  previewInstallmentSchedules,
} from '../../domain/financialLedger';
import { cn, formatCurrency, formatDate } from '../../utils/formatters';

export function GenerateSchedulesModal({
  open,
  onClose,
  groups = [],
  enrollments = [],
  members = [],
  existingSchedules = [],
  allocations = [],
  referenceDate,
  onGenerateSchedules,
  onApplyFutureUpdates,
}) {
  const { addToast } = useToast();
  const [tab, setTab] = useState('generate'); // 'generate' | 'sync'
  const [groupId, setGroupId] = useState('');
  const [cycleMode, setCycleMode] = useState('next_cycle'); // 'next_cycle' | 'all_cycles'
  const [allowInactive, setAllowInactive] = useState(false);

  // Tab 2 state
  const [nextInstallment, setNextInstallment] = useState('');
  const [nextDueDay, setNextDueDay] = useState('');

  useEffect(() => {
    if (!open) return;
    const first = groups[0] || null;
    setTab('generate');
    setGroupId(first?.id || '');
    setCycleMode('next_cycle');
    setAllowInactive(false);
    setNextInstallment(first ? String(first.monthlyInstallment) : '');
    setNextDueDay(first ? String(first.dueDay) : '');
  }, [open, groups]);

  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === groupId) || null,
    [groupId, groups]
  );

  function handleGroupChange(nextId) {
    setGroupId(nextId);
    const grp = groups.find((g) => g.id === nextId);
    if (grp) {
      setNextInstallment(String(grp.monthlyInstallment));
      setNextDueDay(String(grp.dueDay));
    }
  }

  const targetCycles = useMemo(() => {
    if (!selectedGroup) return [];
    if (cycleMode === 'next_cycle') {
      const next = Math.min(selectedGroup.totalCycles, (selectedGroup.currentCycle || 1) + 1);
      return [selectedGroup.currentCycle || 1, next];
    }
    return Array.from({ length: selectedGroup.totalCycles || 1 }, (_, i) => i + 1);
  }, [cycleMode, selectedGroup]);

  const generationPreview = useMemo(() => {
    if (!selectedGroup) {
      return {
        toCreate: [],
        skippedDuplicates: 0,
        skippedInactive: 0,
        adjustedForInitialPayment: 0,
      };
    }
    return previewInstallmentSchedules({
      group: selectedGroup,
      enrollments,
      members,
      existingSchedules,
      targetCycles,
      referenceDate,
      allowInactiveOverride: allowInactive,
    });
  }, [allowInactive, enrollments, existingSchedules, members, referenceDate, selectedGroup, targetCycles]);

  const futureUpdatePreview = useMemo(() => {
    if (!selectedGroup) {
      return { preservedHistorical: [], affectedFuture: [] };
    }
    return previewFutureScheduleUpdate({
      group: selectedGroup,
      existingSchedules,
      allocations,
      nextMonthlyInstallment: Number(nextInstallment) || selectedGroup.monthlyInstallment,
      nextDueDay: Number(nextDueDay) || selectedGroup.dueDay,
      referenceDate,
    });
  }, [allocations, existingSchedules, nextDueDay, nextInstallment, referenceDate, selectedGroup]);

  function handleGenerate() {
    if (!selectedGroup) return;
    const res = onGenerateSchedules({
      groupId: selectedGroup.id,
      targetCycles,
      allowInactiveOverride: allowInactive,
    });
    addToast({
      title: `Generated ${res.toCreate.length} schedule(s)`,
      description: `${selectedGroup.name} · Skipped ${res.skippedDuplicates} existing and ${res.skippedInactive} inactive.`,
      variant: res.toCreate.length > 0 ? 'success' : 'info',
    });
    onClose();
  }

  function handleApplyFuture() {
    if (!selectedGroup) return;
    const amt = Number(nextInstallment);
    const day = Number(nextDueDay);
    if (!Number.isFinite(amt) || amt <= 0 || !Number.isInteger(day) || day < 1 || day > 28) {
      addToast({
        title: 'Invalid schedule update values',
        description: 'Installment must be > 0 and due day must be between 1 and 28.',
        variant: 'danger',
      });
      return;
    }

    const res = onApplyFutureUpdates({
      groupId: selectedGroup.id,
      nextMonthlyInstallment: amt,
      nextDueDay: day,
    });
    addToast({
      title: `Updated ${res.affectedCount} future schedule(s)`,
      description: `Preserved ${res.preservedCount} historical/paid record(s) without modification.`,
      variant: 'success',
    });
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Installment schedule management"
      description="Preview duplicate-safe schedule generation or apply group edits to future obligations only."
      size="lg"
      footer={
        tab === 'generate' ? (
          <>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              leftIcon={CalendarPlus}
              disabled={generationPreview.toCreate.length === 0}
              onClick={handleGenerate}
            >
              Generate {generationPreview.toCreate.length} schedule(s)
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={futureUpdatePreview.affectedFuture.length === 0}
              onClick={handleApplyFuture}
            >
              Apply to {futureUpdatePreview.affectedFuture.length} future schedule(s)
            </Button>
          </>
        )
      }
    >
      <div className="space-y-4">
        {/* Mode Tabs */}
        <div className="grid grid-cols-2 rounded-control border border-border bg-canvas p-0.5">
          {[
            { id: 'generate', label: 'Generate installment schedules' },
            { id: 'sync', label: 'Apply future-only rule changes' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                'h-8 rounded-[6px] px-3 text-xs font-medium transition-colors',
                tab === item.id
                  ? 'bg-surface text-ink-primary shadow-card'
                  : 'text-ink-secondary hover:text-ink-primary'
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        <Select
          label="Chit group"
          value={groupId}
          onChange={(e) => handleGroupChange(e.target.value)}
          options={groups.map((g) => ({
            value: g.id,
            label: `${g.name} (${g.type} · Due day ${g.dueDay} · ${formatCurrency(
              g.monthlyInstallment
            )})`,
          }))}
        />

        {tab === 'generate' ? (
          <div className="space-y-4">
            <Select
              label="Target cycles"
              value={cycleMode}
              onChange={(e) => setCycleMode(e.target.value)}
              options={[
                {
                  value: 'next_cycle',
                  label: `Current & next cycle (Cycles ${selectedGroup?.currentCycle || 1}–${Math.min(
                    selectedGroup?.totalCycles || 1,
                    (selectedGroup?.currentCycle || 1) + 1
                  )})`,
                },
                {
                  value: 'all_cycles',
                  label: `Full group horizon (Cycles 1–${selectedGroup?.totalCycles || 1})`,
                },
              ]}
            />

            <label className="flex items-center gap-2 text-xs text-ink-primary">
              <input
                type="checkbox"
                checked={allowInactive}
                onChange={(e) => setAllowInactive(e.target.checked)}
                className="h-4 w-4 rounded border-border text-brand focus:ring-brand"
              />
              Include inactive members (unchecked by default per eligibility rule)
            </label>

            <div className="grid grid-cols-2 gap-3 rounded-card border border-border bg-canvas p-4 text-xs sm:grid-cols-4">
              <div>
                <p className="text-ink-secondary">New schedules</p>
                <p className="mt-1 text-lg font-semibold text-brand tabular-nums">
                  {generationPreview.toCreate.length}
                </p>
              </div>
              <div>
                <p className="text-ink-secondary">Duplicates skipped</p>
                <p className="mt-1 text-lg font-semibold text-ink-primary tabular-nums">
                  {generationPreview.skippedDuplicates}
                </p>
              </div>
              <div>
                <p className="text-ink-secondary">Inactive skipped</p>
                <p className="mt-1 text-lg font-semibold text-ink-primary tabular-nums">
                  {generationPreview.skippedInactive}
                </p>
              </div>
              <div>
                <p className="text-ink-secondary">Cycle 1 adjusted</p>
                <p className="mt-1 text-lg font-semibold text-ink-primary tabular-nums">
                  {generationPreview.adjustedForInitialPayment}
                </p>
              </div>
            </div>

            {generationPreview.toCreate.length > 0 ? (
              <div className="max-h-44 overflow-y-auto rounded-card border border-border">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-border bg-[#FAFBFD] text-ink-secondary">
                      <th className="px-3 py-2 font-medium">Preview ID</th>
                      <th className="px-3 py-2 font-medium">Member</th>
                      <th className="px-3 py-2 font-medium">Cycle</th>
                      <th className="px-3 py-2 font-medium">Due date</th>
                      <th className="px-3 py-2 font-medium text-right">Expected</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border bg-surface">
                    {generationPreview.toCreate.slice(0, 12).map((sch) => (
                      <tr key={sch.id}>
                        <td className="px-3 py-2 font-mono text-[11px] text-ink-secondary">
                          {sch.id}
                        </td>
                        <td className="px-3 py-2 font-medium text-ink-primary">{sch.memberName}</td>
                        <td className="px-3 py-2 text-ink-secondary">Cycle {sch.cycleNumber}</td>
                        <td className="px-3 py-2 text-ink-secondary">{formatDate(sch.dueDate)}</td>
                        <td className="px-3 py-2 text-right font-semibold text-ink-primary tabular-nums">
                          {formatCurrency(sch.expectedAmount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="flex items-start gap-2 rounded-control border border-border bg-canvas px-3.5 py-2.5 text-xs text-ink-secondary">
                <Info className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
                <p>
                  All eligible active members already have schedules for the selected cycles. No
                  duplicates will be created.
                </p>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-start gap-2 rounded-control border border-[#CBEAD9] bg-status-success-bg px-3.5 py-2.5 text-xs text-[#116B49]">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
              <p className="leading-4">
                Historical protection rule: Existing schedules with recorded payments, past due
                dates, or prior cycles are never rewritten or deleted.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="New monthly installment"
                type="number"
                min="1"
                leftAdornment="₹"
                value={nextInstallment}
                onChange={(e) => setNextInstallment(e.target.value)}
                className="tabular-nums"
              />
              <Input
                label="New monthly due day (1–28)"
                type="number"
                min="1"
                max="28"
                value={nextDueDay}
                onChange={(e) => setNextDueDay(e.target.value)}
                className="tabular-nums"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-card border border-border bg-canvas p-4 text-xs">
              <div>
                <p className="text-ink-secondary">Future schedules affected</p>
                <p className="mt-1 text-lg font-semibold text-brand tabular-nums">
                  {futureUpdatePreview.affectedFuture.length}
                </p>
              </div>
              <div>
                <p className="text-ink-secondary">Historical records preserved</p>
                <p className="mt-1 text-lg font-semibold text-[#116B49] tabular-nums">
                  {futureUpdatePreview.preservedHistorical.length}
                </p>
              </div>
            </div>

            {futureUpdatePreview.affectedFuture.length > 0 ? (
              <ul className="max-h-40 divide-y divide-border overflow-y-auto rounded-card border border-border bg-surface text-xs">
                {futureUpdatePreview.affectedFuture.map((chg) => (
                  <li key={chg.scheduleId} className="flex items-center justify-between px-3.5 py-2">
                    <div>
                      <p className="font-medium text-ink-primary">
                        {chg.memberName} · Cycle {chg.cycleNumber}
                      </p>
                      <p className="font-mono text-[11px] text-ink-secondary">{chg.scheduleId}</p>
                    </div>
                    <div className="text-right tabular-nums">
                      <p className="text-ink-secondary">
                        {formatCurrency(chg.previousExpected)} →{' '}
                        <strong className="text-ink-primary">
                          {formatCurrency(chg.nextExpected)}
                        </strong>
                      </p>
                      <p className="text-[11px] text-ink-secondary">
                        {formatDate(chg.previousDueDate)} → {formatDate(chg.nextDueDate)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-ink-secondary">
                Change the installment amount or due day above to preview affected unpaid future
                schedules.
              </p>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
