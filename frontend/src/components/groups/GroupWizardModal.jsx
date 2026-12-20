import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Info,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { Button, Input, Modal, Select, StatusBadge, useToast } from '../ui';
import {
  ACCOUNTING_TREATMENT_LABELS,
  computeEndMonth,
  getInclusiveMonthCount,
  INITIAL_PAYMENT_DUE_LABELS,
  INITIAL_PAYMENT_MODE_LABELS,
  validateGroupStep1,
  validateGroupStep2,
  validateGroupStep3,
  validateGroupStep4,
  validateGroupStep5,
} from '../../domain/memberGroupValidation';
import { cn, formatCurrency, formatMonthYear } from '../../utils/formatters';

const WIZARD_STEPS = [
  { id: 1, title: 'Basics' },
  { id: 2, title: 'Financials' },
  { id: 3, title: 'Initial pay' },
  { id: 4, title: 'Rules' },
  { id: 5, title: 'Members' },
  { id: 6, title: 'Review' },
];

function createDefaultDraft(group = null, assignedIds = []) {
  if (group) {
    return {
      name: group.name || '',
      type: group.type || 'Auction',
      status: group.status || 'active',
      description: group.description || '',
      chitAmount: String(group.chitAmount || ''),
      memberCount: String(group.memberCount || ''),
      monthlyInstallment: String(group.monthlyInstallment || ''),
      startMonth: group.startMonth || '2027-01',
      endMonth: group.endMonth || '',
      dueDay: String(group.dueDay || 5),
      initialPaymentConfig: {
        mode: group.initialPaymentConfig?.mode || 'none',
        amount: String(group.initialPaymentConfig?.amount ?? ''),
        dueDateRule: group.initialPaymentConfig?.dueDateRule || 'on_enrollment',
        accountingTreatment:
          group.initialPaymentConfig?.accountingTreatment || 'refundable',
        notes: group.initialPaymentConfig?.notes || '',
      },
      rules: {
        // Friendship defaults
        recipientSelectionRule:
          group.rules?.recipientSelectionRule || 'predefined_rotation',
        cycleFrequency: group.rules?.cycleFrequency || 'monthly',
        postReceiptContributionRule:
          group.rules?.postReceiptContributionRule || 'continues_fixed_installment',
        latePaymentPolicy: group.rules?.latePaymentPolicy || 'grace_period_only',
        // Auction defaults
        commissionType: group.rules?.commissionType || 'percentage_of_chit',
        commissionValue: String(group.rules?.commissionValue ?? 5),
        dividendPoolRule:
          group.rules?.dividendPoolRule || 'bid_discount_minus_commission',
        dividendDistributionRule:
          group.rules?.dividendDistributionRule || 'equal_all_members',
        roundingRule: group.rules?.roundingRule || 'nearest_rupee',
        remainderHandling: group.rules?.remainderHandling || 'carry_forward_pool',
        winnerEligibility:
          group.rules?.winnerEligibility || 'non_prized_and_no_overdue',
        cooldownCycles: String(group.rules?.cooldownCycles ?? 0),
        deductionsAndAdjustments: group.rules?.deductionsAndAdjustments || '',
        agreementNotes: group.rules?.agreementNotes || '',
      },
      assignedMemberIds: [...assignedIds],
    };
  }

  return {
    name: '',
    type: 'Auction',
    status: 'active',
    description: '',
    chitAmount: '200000',
    memberCount: '10',
    monthlyInstallment: '20000',
    startMonth: '2027-01',
    endMonth: '2027-10',
    dueDay: '5',
    initialPaymentConfig: {
      mode: 'none',
      amount: '',
      dueDateRule: 'on_enrollment',
      accountingTreatment: 'refundable',
      notes: '',
    },
    rules: {
      recipientSelectionRule: 'predefined_rotation',
      cycleFrequency: 'monthly',
      postReceiptContributionRule: 'continues_fixed_installment',
      latePaymentPolicy: 'grace_period_only',
      commissionType: 'percentage_of_chit',
      commissionValue: '5',
      dividendPoolRule: 'bid_discount_minus_commission',
      dividendDistributionRule: 'equal_all_members',
      roundingRule: 'nearest_rupee',
      remainderHandling: 'carry_forward_pool',
      winnerEligibility: 'non_prized_and_no_overdue',
      cooldownCycles: '0',
      deductionsAndAdjustments:
        'Unpaid installments or agreed bank charges are deducted before payout release.',
      agreementNotes: '',
    },
    assignedMemberIds: [],
  };
}

export function GroupWizardModal({
  open,
  onClose,
  group = null,
  initialAssignedIds = [],
  existingGroups = [],
  members = [],
  onSave,
}) {
  const { addToast } = useToast();
  const isEditing = Boolean(group);

  const [step, setStep] = useState(1);
  const [draft, setDraft] = useState(() => createDefaultDraft(group, initialAssignedIds));
  const [errors, setErrors] = useState({});
  const [memberSearch, setMemberSearch] = useState('');

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setDraft(createDefaultDraft(group, initialAssignedIds));
    setErrors({});
    setMemberSearch('');
  }, [open, group, initialAssignedIds]);

  function updateField(field, value) {
    setDraft((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined, form: undefined }));
  }

  function updateInitialConfig(field, value) {
    setDraft((prev) => ({
      ...prev,
      initialPaymentConfig: { ...prev.initialPaymentConfig, [field]: value },
    }));
    setErrors((prev) => ({ ...prev, [field]: undefined, form: undefined }));
  }

  function updateRules(field, value) {
    setDraft((prev) => ({
      ...prev,
      rules: { ...prev.rules, [field]: value },
    }));
    setErrors((prev) => ({ ...prev, [field]: undefined, form: undefined }));
  }

  function validateStep(stepNumber) {
    if (stepNumber === 1) return validateGroupStep1(draft, existingGroups, group?.id || null);
    if (stepNumber === 2) return validateGroupStep2(draft);
    if (stepNumber === 3) return validateGroupStep3(draft);
    if (stepNumber === 4) return validateGroupStep4(draft);
    if (stepNumber === 5) return validateGroupStep5(draft);
    return {};
  }

  function handleNext() {
    const stepErrors = validateStep(step);
    if (Object.keys(stepErrors).length > 0) {
      setErrors(stepErrors);
      return;
    }
    setErrors({});
    setStep((s) => Math.min(6, s + 1));
  }

  function handlePrevious() {
    setErrors({});
    setStep((s) => Math.max(1, s - 1));
  }

  function handleFinalSubmit() {
    const allErrors = {
      ...validateGroupStep1(draft, existingGroups, group?.id || null),
      ...validateGroupStep2(draft),
      ...validateGroupStep3(draft),
      ...validateGroupStep4(draft),
      ...validateGroupStep5(draft),
    };
    if (Object.keys(allErrors).length > 0) {
      setErrors(allErrors);
      addToast({
        title: 'Please resolve configuration errors',
        description: Object.values(allErrors)[0],
        variant: 'danger',
      });
      return;
    }

    try {
      const saved = onSave(draft);
      addToast({
        title: isEditing ? `Group updated (${saved.id})` : `Chit group created (${saved.id})`,
        description: `${saved.name} · ${saved.type} Chit · ${draft.assignedMemberIds.length}/${saved.memberCount} members assigned.`,
        variant: 'success',
      });
      onClose();
    } catch (err) {
      addToast({
        title: 'Unable to save chit group',
        description: err.message || 'Check your configuration and try again.',
        variant: 'danger',
      });
    }
  }

  // Step 2 live consistency helpers
  const computedMonths = getInclusiveMonthCount(draft.startMonth, draft.endMonth);
  const computedPool =
    (Number(draft.memberCount) || 0) * (Number(draft.monthlyInstallment) || 0);
  const isFinancialConsistent =
    Number(draft.chitAmount) > 0 &&
    computedPool === Math.round(Number(draft.chitAmount)) &&
    computedMonths === Number(draft.memberCount);

  // Step 5 member filtering
  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return members.filter((m) => {
      if (!q) return true;
      return `${m.id} ${m.fullName} ${m.phone}`.toLowerCase().includes(q);
    });
  }, [memberSearch, members]);

  const selectedMembersList = useMemo(
    () =>
      draft.assignedMemberIds
        .map((id) => members.find((m) => m.id === id))
        .filter(Boolean),
    [draft.assignedMemberIds, members]
  );

  function addMemberToDraft(member) {
    if (member.status !== 'active') return;
    if (draft.assignedMemberIds.includes(member.id)) return;
    const cap = Number(draft.memberCount) || 0;
    if (cap > 0 && draft.assignedMemberIds.length >= cap) {
      setErrors({
        assignedMemberIds: `Group capacity is ${cap} members. Remove someone or increase capacity in Step 2.`,
      });
      return;
    }
    setErrors((prev) => ({ ...prev, assignedMemberIds: undefined }));
    setDraft((prev) => ({
      ...prev,
      assignedMemberIds: [...prev.assignedMemberIds, member.id],
    }));
  }

  function removeMemberFromDraft(memberId) {
    setErrors((prev) => ({ ...prev, assignedMemberIds: undefined }));
    setDraft((prev) => ({
      ...prev,
      assignedMemberIds: prev.assignedMemberIds.filter((id) => id !== memberId),
    }));
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? `Edit chit group · ${group.id}` : 'Create chit group'}
      description={`Step ${step} of ${WIZARD_STEPS.length} — ${WIZARD_STEPS[step - 1].title}`}
      size="xl"
      footer={
        <div className="flex w-full items-center justify-between gap-3">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>

          <div className="flex items-center gap-2">
            {step > 1 ? (
              <Button variant="secondary" leftIcon={ChevronLeft} onClick={handlePrevious}>
                Previous
              </Button>
            ) : null}

            {step < 6 ? (
              <Button variant="primary" rightIcon={ChevronRight} onClick={handleNext}>
                Continue
              </Button>
            ) : (
              <Button variant="primary" leftIcon={Check} onClick={handleFinalSubmit}>
                {isEditing ? 'Save group changes' : 'Create chit group'}
              </Button>
            )}
          </div>
        </div>
      }
    >
      {/* Stepper Bar */}
      <nav aria-label="Group configuration steps" className="mb-6">
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {WIZARD_STEPS.map((item) => {
            const isCurrent = item.id === step;
            const isDone = item.id < step;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  disabled={item.id > step}
                  onClick={() => {
                    if (item.id < step) {
                      setErrors({});
                      setStep(item.id);
                    }
                  }}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-control border px-2.5 py-2 text-left text-xs font-medium transition-colors',
                    isCurrent
                      ? 'border-brand bg-brand-subtle text-[#2452BF]'
                      : isDone
                      ? 'border-[#CBEAD9] bg-status-success-bg text-[#116B49] hover:border-status-success'
                      : 'border-border bg-canvas text-ink-secondary opacity-70 cursor-not-allowed'
                  )}
                >
                  <span
                    className={cn(
                      'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold',
                      isCurrent
                        ? 'bg-brand text-white'
                        : isDone
                        ? 'bg-status-success text-white'
                        : 'bg-border text-ink-secondary'
                    )}
                  >
                    {isDone ? <Check className="h-3 w-3" strokeWidth={2} /> : item.id}
                  </span>
                  <span className="truncate">{item.title}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* STEP 1: Basic Details */}
      {step === 1 ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Input
                label="Group name"
                required
                value={draft.name}
                onChange={(e) => updateField('name', e.target.value)}
                error={errors.name}
                placeholder="e.g. Bharathi Gold 4L"
              />
            </div>

            <Select
              label="Group status"
              value={draft.status}
              onChange={(e) => updateField('status', e.target.value)}
              options={[
                { value: 'active', label: 'Active' },
                { value: 'draft', label: 'Draft' },
                { value: 'paused', label: 'Paused' },
              ]}
            />
          </div>

          <div>
            <p className="text-[13px] font-medium text-ink-primary">
              Chit group type <span className="text-status-danger">*</span>
            </p>
            <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[
                {
                  type: 'Auction',
                  title: 'Auction Chit',
                  desc: 'Monthly bidding/discount cycles with configurable commission, dividend pool, and eligibility rules.',
                },
                {
                  type: 'Friendship',
                  title: 'Friendship Chit',
                  desc: 'Fixed monthly contribution with no bidding and a designated recipient for each cycle.',
                },
              ].map((option) => {
                const selected = draft.type === option.type;
                return (
                  <button
                    key={option.type}
                    type="button"
                    onClick={() => updateField('type', option.type)}
                    className={cn(
                      'rounded-card border p-4 text-left transition-colors',
                      selected
                        ? 'border-brand bg-brand-subtle/50 ring-1 ring-brand'
                        : 'border-border bg-surface hover:border-border-strong'
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-ink-primary">
                        {option.title}
                      </span>
                      <span
                        className={cn(
                          'h-4 w-4 rounded-full border flex items-center justify-center',
                          selected ? 'border-brand bg-brand' : 'border-border-strong'
                        )}
                      >
                        {selected ? <span className="h-1.5 w-1.5 rounded-full bg-white" /> : null}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-5 text-ink-secondary">{option.desc}</p>
                  </button>
                );
              })}
            </div>
            {errors.type ? (
              <p className="mt-1 text-xs font-medium text-status-danger">{errors.type}</p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="group-desc" className="text-[13px] font-medium text-ink-primary">
              Description (optional)
            </label>
            <textarea
              id="group-desc"
              rows={2}
              value={draft.description}
              onChange={(e) => updateField('description', e.target.value)}
              placeholder="Purpose, participant circle, or agreement summary"
              className="w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
          </div>
        </div>
      ) : null}

      {/* STEP 2: Financial Configuration */}
      {step === 2 ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input
              label="Total chit amount"
              required
              type="number"
              min="1"
              leftAdornment="₹"
              value={draft.chitAmount}
              onChange={(e) => updateField('chitAmount', e.target.value)}
              error={errors.chitAmount}
              className="tabular-nums"
            />

            <Input
              label="Number of members"
              required
              type="number"
              min="2"
              max="100"
              value={draft.memberCount}
              onChange={(e) => updateField('memberCount', e.target.value)}
              error={errors.memberCount}
              className="tabular-nums"
            />

            <div>
              <Input
                label="Monthly installment"
                required
                type="number"
                min="1"
                leftAdornment="₹"
                value={draft.monthlyInstallment}
                onChange={(e) => updateField('monthlyInstallment', e.target.value)}
                error={errors.monthlyInstallment}
                className="tabular-nums"
              />
              {Number(draft.chitAmount) > 0 && Number(draft.memberCount) >= 2 ? (
                <button
                  type="button"
                  onClick={() =>
                    updateField(
                      'monthlyInstallment',
                      String(Math.round(Number(draft.chitAmount) / Number(draft.memberCount)))
                    )
                  }
                  className="mt-1 text-xs font-medium text-brand hover:underline"
                >
                  Set to {formatCurrency(Number(draft.chitAmount) / Number(draft.memberCount))} / member
                </button>
              ) : null}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input
              label="Start month"
              required
              type="month"
              value={draft.startMonth}
              onChange={(e) => updateField('startMonth', e.target.value)}
              error={errors.startMonth}
            />

            <div>
              <Input
                label="End month"
                required
                type="month"
                value={draft.endMonth}
                onChange={(e) => updateField('endMonth', e.target.value)}
                error={errors.endMonth}
              />
              {draft.startMonth && Number(draft.memberCount) >= 2 ? (
                <button
                  type="button"
                  onClick={() =>
                    updateField(
                      'endMonth',
                      computeEndMonth(draft.startMonth, Number(draft.memberCount))
                    )
                  }
                  className="mt-1 text-xs font-medium text-brand hover:underline"
                >
                  Match {draft.memberCount} cycles (
                  {formatMonthYear(computeEndMonth(draft.startMonth, Number(draft.memberCount)))})
                </button>
              ) : null}
            </div>

            <Input
              label="Fixed monthly due day"
              required
              type="number"
              min="1"
              max="28"
              value={draft.dueDay}
              onChange={(e) => updateField('dueDay', e.target.value)}
              error={errors.dueDay}
              hint="Day 1–28 of every month"
              className="tabular-nums"
            />
          </div>

          {/* Live Consistency Check */}
          <div
            className={cn(
              'grid grid-cols-1 gap-3 rounded-card border p-4 text-xs sm:grid-cols-3',
              isFinancialConsistent
                ? 'border-[#CBEAD9] bg-status-success-bg/60'
                : 'border-[#F3DFB5] bg-status-warning-bg/70'
            )}
          >
            <div>
              <p className="text-ink-secondary">Computed duration</p>
              <p className="mt-1 text-sm font-semibold text-ink-primary tabular-nums">
                {computedMonths > 0 ? `${computedMonths} months` : 'Invalid range'}
              </p>
            </div>
            <div>
              <p className="text-ink-secondary">Members × Installment</p>
              <p className="mt-1 text-sm font-semibold text-ink-primary tabular-nums">
                {formatCurrency(computedPool)}
              </p>
            </div>
            <div>
              <p className="text-ink-secondary">Consistency status</p>
              <p
                className={cn(
                  'mt-1 text-sm font-semibold',
                  isFinancialConsistent ? 'text-[#116B49]' : 'text-[#8F6210]'
                )}
              >
                {isFinancialConsistent ? 'Internally consistent' : 'Needs alignment'}
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {/* STEP 3: Initial Payment Configuration */}
      {step === 3 ? (
        <div className="space-y-4">
          <Select
            label="Initial payment requirement"
            required
            value={draft.initialPaymentConfig.mode}
            onChange={(e) => updateInitialConfig('mode', e.target.value)}
            error={errors.mode}
            options={[
              { value: 'none', label: 'None — No initial payment collected' },
              { value: 'optional', label: 'Optional — Allowed on enrollment' },
              { value: 'mandatory', label: 'Mandatory — Required prior to Cycle 1' },
            ]}
          />

          {draft.initialPaymentConfig.mode !== 'none' ? (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                  label="Initial payment amount"
                  required
                  type="number"
                  min="1"
                  leftAdornment="₹"
                  value={draft.initialPaymentConfig.amount}
                  onChange={(e) => updateInitialConfig('amount', e.target.value)}
                  error={errors.amount}
                  className="tabular-nums"
                />

                <Select
                  label="Due-date rule"
                  required
                  value={draft.initialPaymentConfig.dueDateRule}
                  onChange={(e) => updateInitialConfig('dueDateRule', e.target.value)}
                  error={errors.dueDateRule}
                  options={Object.entries(INITIAL_PAYMENT_DUE_LABELS).map(([val, label]) => ({
                    value: val,
                    label,
                  }))}
                />
              </div>

              <Select
                label="Accounting treatment"
                required
                value={draft.initialPaymentConfig.accountingTreatment}
                onChange={(e) => updateInitialConfig('accountingTreatment', e.target.value)}
                error={errors.accountingTreatment}
                options={Object.entries(ACCOUNTING_TREATMENT_LABELS).map(([val, label]) => ({
                  value: val,
                  label,
                }))}
              />

              <div className="flex items-start gap-2.5 rounded-control border border-[#D3E0FA] bg-brand-subtle px-3.5 py-2.5 text-xs text-[#2452BF]">
                <Info className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
                <p className="leading-4">
                  Anti-double-counting policy:{' '}
                  {draft.initialPaymentConfig.accountingTreatment ===
                  'included_in_first_installment'
                    ? 'Initial payment settles Cycle 1 installment directly rather than adding a second Cycle 1 charge.'
                    : draft.initialPaymentConfig.accountingTreatment === 'adjustable'
                    ? 'Initial payment is held as a credit and applied to the final cycle without double-counting cash collected.'
                    : draft.initialPaymentConfig.accountingTreatment === 'refundable'
                    ? 'Held separately as a refundable security deposit and excluded from monthly pool collections.'
                    : 'Tracked as a separate administrative fee outside chit installment schedules.'}
                </p>
              </div>

              <Input
                label="Policy notes (optional)"
                value={draft.initialPaymentConfig.notes}
                onChange={(e) => updateInitialConfig('notes', e.target.value)}
                placeholder="Notes on refund timing or partial initial payment allowance"
              />
            </>
          ) : (
            <div className="rounded-card border border-border bg-canvas p-4 text-xs text-ink-secondary">
              No initial payment or joining deposit will be scheduled for members of this group.
            </div>
          )}
        </div>
      ) : null}

      {/* STEP 4: Group-Specific Rules */}
      {step === 4 ? (
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-control border border-border bg-canvas px-3.5 py-2.5 text-xs text-ink-secondary">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-ink-primary" strokeWidth={1.5} />
            <p className="leading-4">
              Configuring rules for{' '}
              <strong className="text-ink-primary">
                {draft.type === 'Auction' ? 'an Auction Chit' : 'a Friendship Chit'}
              </strong>
              . Values below represent this group&apos;s explicit agreement rather than a universal
              hardcoded formula.
            </p>
          </div>

          {draft.type === 'Friendship' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Select
                  label="Recipient selection rule"
                  required
                  value={draft.rules.recipientSelectionRule}
                  onChange={(e) => updateRules('recipientSelectionRule', e.target.value)}
                  error={errors.recipientSelectionRule}
                  options={[
                    { value: 'predefined_rotation', label: 'Predefined member rotation' },
                    { value: 'admin_assigned_monthly', label: 'Organizer assigned per cycle' },
                    { value: 'random_draw', label: 'Draw of lots among non-recipients' },
                  ]}
                />

                <Select
                  label="Post-receipt contribution rule"
                  required
                  value={draft.rules.postReceiptContributionRule}
                  onChange={(e) => updateRules('postReceiptContributionRule', e.target.value)}
                  error={errors.postReceiptContributionRule}
                  options={[
                    {
                      value: 'continues_fixed_installment',
                      label: 'Recipient continues fixed monthly installment',
                    },
                    {
                      value: 'custom_agreement',
                      label: 'Per written group agreement',
                    },
                  ]}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Select
                  label="Cycle cadence"
                  value={draft.rules.cycleFrequency}
                  onChange={(e) => updateRules('cycleFrequency', e.target.value)}
                  options={[{ value: 'monthly', label: 'Monthly cycle' }]}
                />

                <Select
                  label="Late payment handling"
                  value={draft.rules.latePaymentPolicy}
                  onChange={(e) => updateRules('latePaymentPolicy', e.target.value)}
                  options={[
                    { value: 'grace_period_only', label: 'Grace period reminders only' },
                    { value: 'manual_review', label: 'Organizer manual review' },
                  ]}
                />
              </div>

              <Input
                label="Agreement notes"
                value={draft.rules.agreementNotes}
                onChange={(e) => updateRules('agreementNotes', e.target.value)}
                placeholder="Document mutual swap rules or recipient verification notes"
              />
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Select
                  label="Organizer commission basis"
                  required
                  value={draft.rules.commissionType}
                  onChange={(e) => updateRules('commissionType', e.target.value)}
                  error={errors.commissionType}
                  options={[
                    { value: 'percentage_of_chit', label: 'Percentage of chit value (%)' },
                    { value: 'flat_per_cycle', label: 'Flat rupee amount per cycle (₹)' },
                  ]}
                />

                <Input
                  label={
                    draft.rules.commissionType === 'flat_per_cycle'
                      ? 'Commission amount (₹)'
                      : 'Commission rate (%)'
                  }
                  required
                  type="number"
                  min="0"
                  step="0.5"
                  value={draft.rules.commissionValue}
                  onChange={(e) => updateRules('commissionValue', e.target.value)}
                  error={errors.commissionValue}
                  className="tabular-nums"
                />

                <Input
                  label="Winner cooldown cycles"
                  required
                  type="number"
                  min="0"
                  max="12"
                  value={draft.rules.cooldownCycles}
                  onChange={(e) => updateRules('cooldownCycles', e.target.value)}
                  error={errors.cooldownCycles}
                  hint="0 = no cooldown; non-prized only"
                  className="tabular-nums"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Select
                  label="Dividend distribution rule"
                  required
                  value={draft.rules.dividendDistributionRule}
                  onChange={(e) => updateRules('dividendDistributionRule', e.target.value)}
                  error={errors.dividendDistributionRule}
                  options={[
                    { value: 'equal_all_members', label: 'Equal across all enrolled members' },
                    {
                      value: 'non_prized_members_only',
                      label: 'Shared among non-prized members only',
                    },
                    { value: 'admin_configured_split', label: 'Custom organizer-configured split' },
                  ]}
                />

                <Select
                  label="Winner eligibility"
                  required
                  value={draft.rules.winnerEligibility}
                  onChange={(e) => updateRules('winnerEligibility', e.target.value)}
                  error={errors.winnerEligibility}
                  options={[
                    {
                      value: 'non_prized_and_no_overdue',
                      label: 'Non-prized members with zero overdue dues',
                    },
                    { value: 'non_prized_only', label: 'Any non-prized member' },
                    { value: 'any_active_member', label: 'Any active member' },
                  ]}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Select
                  label="Dividend rounding rule"
                  required
                  value={draft.rules.roundingRule}
                  onChange={(e) => updateRules('roundingRule', e.target.value)}
                  error={errors.roundingRule}
                  options={[
                    { value: 'nearest_rupee', label: 'Round to nearest rupee' },
                    { value: 'floor_rupee', label: 'Round down (floor)' },
                    { value: 'ceil_rupee', label: 'Round up (ceiling)' },
                  ]}
                />

                <Select
                  label="Rounding remainder handling"
                  value={draft.rules.remainderHandling}
                  onChange={(e) => updateRules('remainderHandling', e.target.value)}
                  options={[
                    { value: 'carry_forward_pool', label: 'Carry forward to next cycle pool' },
                    { value: 'organizer_adjustment', label: 'Adjust in organizer ledger' },
                  ]}
                />
              </div>

              <Input
                label="Permitted deductions & adjustments"
                value={draft.rules.deductionsAndAdjustments}
                onChange={(e) => updateRules('deductionsAndAdjustments', e.target.value)}
                placeholder="e.g. Deduct pending arrears or surety documentation fees prior to payout"
              />
            </div>
          )}
        </div>
      ) : null}

      {/* STEP 5: Member Assignment */}
      {step === 5 ? (
        <div className="space-y-4">
          {errors.assignedMemberIds ? (
            <div className="flex items-start gap-2 rounded-control border border-[#F6D0D0] bg-status-danger-bg px-3 py-2 text-xs font-medium text-[#B33939]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
              <span>{errors.assignedMemberIds}</span>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border bg-canvas px-3.5 py-2.5 text-xs">
            <span className="text-ink-secondary">
              Capacity:{' '}
              <strong className="font-semibold text-ink-primary tabular-nums">
                {draft.assignedMemberIds.length} / {draft.memberCount}
              </strong>{' '}
              members assigned
            </span>
            {draft.assignedMemberIds.length < Number(draft.memberCount) ? (
              <span className="font-medium text-[#8F6210]">
                {Number(draft.memberCount) - draft.assignedMemberIds.length} open seat(s) remaining
              </span>
            ) : (
              <span className="font-medium text-[#116B49]">Full group capacity filled</span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Available Members */}
            <div className="flex flex-col rounded-card border border-border bg-surface">
              <div className="border-b border-border p-3">
                <p className="text-xs font-semibold text-ink-primary">Available directory members</p>
                <div className="relative mt-2">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-secondary"
                    strokeWidth={1.5}
                  />
                  <input
                    id="wizard-member-search"
                    name="wizardMemberSearch"
                    type="search"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Search members to assign"
                    aria-label="Search members to assign"
                    className="h-8 w-full rounded-control border border-border bg-canvas pl-8 pr-3 text-xs text-ink-primary placeholder:text-ink-muted focus:border-brand focus:bg-surface focus:outline-none"
                  />
                </div>
              </div>

              <ul className="max-h-64 divide-y divide-border overflow-y-auto">
                {filteredMembers.length === 0 ? (
                  <li className="px-3.5 py-4 text-center text-xs text-ink-secondary">
                    No matching members found.
                  </li>
                ) : (
                  filteredMembers.map((mem) => {
                    const isAssigned = draft.assignedMemberIds.includes(mem.id);
                    const isInactive = mem.status !== 'active';

                    return (
                      <li
                        key={mem.id}
                        className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-ink-primary">
                            {mem.fullName}{' '}
                            <span className="font-mono text-[11px] text-ink-secondary">
                              ({mem.id})
                            </span>
                          </p>
                          <p className="font-mono text-[11px] text-ink-secondary">{mem.phone}</p>
                        </div>

                        {isInactive ? (
                          <StatusBadge status="inactive" />
                        ) : isAssigned ? (
                          <span className="rounded-[6px] border border-[#CBEAD9] bg-status-success-bg px-2 py-0.5 text-[11px] font-medium text-[#116B49]">
                            Assigned
                          </span>
                        ) : (
                          <Button
                            size="sm"
                            variant="secondary"
                            leftIcon={Plus}
                            onClick={() => addMemberToDraft(mem)}
                          >
                            Assign
                          </Button>
                        )}
                      </li>
                    );
                  })
                )}
              </ul>
            </div>

            {/* Selected Members */}
            <div className="flex flex-col rounded-card border border-border bg-surface">
              <div className="flex items-center justify-between border-b border-border p-3">
                <p className="text-xs font-semibold text-ink-primary">
                  Selected members ({selectedMembersList.length})
                </p>
                {selectedMembersList.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => updateField('assignedMemberIds', [])}
                    className="text-xs font-medium text-status-danger hover:underline"
                  >
                    Clear all
                  </button>
                ) : null}
              </div>

              <ul className="max-h-72 flex-1 divide-y divide-border overflow-y-auto">
                {selectedMembersList.length === 0 ? (
                  <li className="px-4 py-8 text-center text-xs text-ink-secondary">
                    No members selected yet. Choose members from the directory list on the left.
                  </li>
                ) : (
                  selectedMembersList.map((mem, idx) => (
                    <li
                      key={mem.id}
                      className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="font-mono text-[11px] text-ink-secondary tabular-nums">
                          #{idx + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-medium text-ink-primary">{mem.fullName}</p>
                          <p className="font-mono text-[11px] text-ink-secondary">{mem.phone}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Remove ${mem.fullName}`}
                        onClick={() => removeMemberFromDraft(mem.id)}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-control text-ink-secondary hover:bg-status-danger-bg hover:text-status-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                    </li>
                  ))
                )}
              </ul>
            </div>
          </div>
        </div>
      ) : null}

      {/* STEP 6: Review & Confirmation */}
      {step === 6 ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-card border border-border bg-canvas p-4 text-xs">
              <p className="font-semibold text-ink-primary">Basic & financial summary</p>
              <dl className="mt-2.5 space-y-1.5">
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-secondary">Group name</dt>
                  <dd className="font-medium text-ink-primary">{draft.name}</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-ink-secondary">Type & status</dt>
                  <dd className="flex items-center gap-2 font-medium text-ink-primary">
                    <span>{draft.type} Chit</span>
                    <StatusBadge status={draft.status} />
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-secondary">Chit amount</dt>
                  <dd className="font-semibold text-ink-primary tabular-nums">
                    {formatCurrency(draft.chitAmount)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-secondary">Monthly installment</dt>
                  <dd className="font-semibold text-ink-primary tabular-nums">
                    {formatCurrency(draft.monthlyInstallment)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-secondary">Schedule</dt>
                  <dd className="text-ink-primary">
                    {formatMonthYear(draft.startMonth)} – {formatMonthYear(draft.endMonth)} (Day{' '}
                    {draft.dueDay})
                  </dd>
                </div>
              </dl>
            </div>

            <div className="rounded-card border border-border bg-canvas p-4 text-xs">
              <p className="font-semibold text-ink-primary">Initial payment & rules</p>
              <dl className="mt-2.5 space-y-1.5">
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-secondary">Initial payment</dt>
                  <dd className="font-medium text-ink-primary">
                    {INITIAL_PAYMENT_MODE_LABELS[draft.initialPaymentConfig.mode]}
                  </dd>
                </div>
                {draft.initialPaymentConfig.mode !== 'none' ? (
                  <>
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-secondary">Amount</dt>
                      <dd className="font-semibold text-ink-primary tabular-nums">
                        {formatCurrency(draft.initialPaymentConfig.amount)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="shrink-0 text-ink-secondary">Treatment</dt>
                      <dd className="text-right text-ink-primary">
                        {draft.initialPaymentConfig.accountingTreatment ===
                        'included_in_first_installment'
                          ? 'Included in Cycle 1 installment'
                          : ACCOUNTING_TREATMENT_LABELS[
                              draft.initialPaymentConfig.accountingTreatment
                            ]}
                      </dd>
                    </div>
                  </>
                ) : null}

                {draft.type === 'Auction' ? (
                  <>
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-secondary">Commission</dt>
                      <dd className="font-medium text-ink-primary tabular-nums">
                        {draft.rules.commissionType === 'flat_per_cycle'
                          ? formatCurrency(draft.rules.commissionValue)
                          : `${draft.rules.commissionValue}%`}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-secondary">Rounding & cooldown</dt>
                      <dd className="text-ink-primary">
                        {draft.rules.roundingRule.replace(/_/g, ' ')} · {draft.rules.cooldownCycles}{' '}
                        cycle(s)
                      </dd>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-secondary">Recipient rule</dt>
                    <dd className="text-right text-ink-primary">
                      {draft.rules.recipientSelectionRule.replace(/_/g, ' ')}
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          </div>

          <div className="rounded-card border border-border bg-surface p-4">
            <div className="flex items-center justify-between text-xs">
              <p className="font-semibold text-ink-primary">
                Assigned members ({selectedMembersList.length} / {draft.memberCount} configured seats)
              </p>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {selectedMembersList.map((mem) => (
                <span
                  key={mem.id}
                  className="inline-flex items-center gap-1.5 rounded-[6px] border border-border bg-canvas px-2.5 py-1 text-xs font-medium text-ink-primary"
                >
                  {mem.fullName}
                  <span className="font-mono text-[11px] text-ink-secondary">{mem.id}</span>
                </span>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
