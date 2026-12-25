import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Building2,
  Database,
  Globe,
  Receipt,
  Save,
  Sliders,
  Upload,
} from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Select,
  useToast,
} from '../components/ui';
import { useDashboardData } from '../data/DashboardContext';
import {
  validateSettings,
  VALID_DATE_FORMATS,
  VALID_TIMEZONES,
} from '../domain/settingsEngine';
import { cn } from '../utils/formatters';

function ToggleRow({ id, label, description, checked, onChange }) {
  return (
    <label
      htmlFor={id}
      className="flex cursor-pointer items-start justify-between gap-4 rounded-control border border-border bg-canvas px-3.5 py-3"
    >
      <div>
        <p className="text-[13px] font-medium text-ink-primary">{label}</p>
        {description ? (
          <p className="mt-0.5 text-xs text-ink-secondary">{description}</p>
        ) : null}
      </div>
      <input
        id={id}
        type="checkbox"
        checked={Boolean(checked)}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 h-4 w-4 rounded border-border text-brand focus:ring-brand"
      />
    </label>
  );
}

export function SettingsPage() {
  const { addToast } = useToast();
  const { settings, updateSettings } = useDashboardData();

  const [draft, setDraft] = useState(settings);
  const [errors, setErrors] = useState({});
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setDraft(settings);
    setDirty(false);
    setErrors({});
  }, [settings]);

  function updateSection(section, field, value) {
    setDraft((prev) => ({
      ...prev,
      [section]: {
        ...prev[section],
        [field]: value,
      },
    }));
    setDirty(true);
  }

  function handleLogoUpload(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      addToast({
        title: 'Unsupported file type',
        description: 'Select a PNG, JPEG, or WebP image for the organization logo.',
        variant: 'danger',
      });
      return;
    }
    if (file.size > 512 * 1024) {
      addToast({
        title: 'Logo file too large',
        description: 'Please upload an image smaller than 512 KB.',
        variant: 'danger',
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      updateSection('organization', 'logoDataUrl', String(reader.result || ''));
    };
    reader.readAsDataURL(file);
  }

  function handleSave(event) {
    event.preventDefault();
    const validation = validateSettings(draft);
    if (Object.keys(validation).length > 0) {
      setErrors(validation);
      addToast({
        title: 'Please fix highlighted settings',
        description: Object.values(validation)[0],
        variant: 'danger',
      });
      return;
    }

    try {
      const saved = updateSettings(draft);
      setDraft(saved);
      setErrors({});
      setDirty(false);
      addToast({
        title: 'Application settings saved',
        description:
          'Updated preferences in mock session and appended an entry to Audit Logs.',
        variant: 'success',
      });
    } catch (err) {
      setErrors(err.validationErrors || {});
      addToast({
        title: 'Could not save settings',
        description: err.message,
        variant: 'danger',
      });
    }
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink-primary">
            Application settings
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Single-organizer administration preferences, regional formatting, receipt rules, and
            mock safety notices.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {dirty ? (
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setDraft(settings);
                setErrors({});
                setDirty(false);
              }}
            >
              Discard changes
            </Button>
          ) : null}
          <Button type="submit" variant="primary" leftIcon={Save} disabled={!dirty}>
            Save settings
          </Button>
        </div>
      </div>

      {/* A. Organization Settings */}
      <Card>
        <CardHeader
          action={<Building2 className="h-4 w-4 text-ink-secondary" strokeWidth={1.5} />}
        >
          <CardTitle>Organization settings</CardTitle>
          <CardDescription>
            Single-organizer admin profile shown on statements, exported reports, and receipts
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Input
              label="Organization name"
              required
              value={draft.organization.organizationName}
              error={errors.organizationName}
              onChange={(e) => updateSection('organization', 'organizationName', e.target.value)}
            />
            <Input
              label="Organizer / Administrator name"
              required
              value={draft.organization.organizerName}
              error={errors.organizerName}
              onChange={(e) => updateSection('organization', 'organizerName', e.target.value)}
            />
            <Input
              label="Contact phone"
              required
              value={draft.organization.contactPhone}
              error={errors.contactPhone}
              onChange={(e) => updateSection('organization', 'contactPhone', e.target.value)}
            />
            <Input
              label="Contact email"
              type="email"
              required
              value={draft.organization.contactEmail}
              error={errors.contactEmail}
              onChange={(e) => updateSection('organization', 'contactEmail', e.target.value)}
            />
          </div>

          <Input
            label="Registered office address"
            value={draft.organization.address}
            onChange={(e) => updateSection('organization', 'address', e.target.value)}
          />

          <div className="flex flex-wrap items-center gap-4 rounded-control border border-border bg-canvas p-3.5">
            {draft.organization.logoDataUrl ? (
              <img
                src={draft.organization.logoDataUrl}
                alt="Organization logo preview"
                className="h-12 w-12 rounded-control border border-border bg-surface object-contain p-1"
              />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-control border border-dashed border-border bg-surface text-xs font-semibold text-ink-secondary">
                Logo
              </div>
            )}
            <div className="flex-1 min-w-[200px]">
              <p className="text-xs font-medium text-ink-primary">Organization logo (optional)</p>
              <p className="text-[11px] text-ink-secondary">
                Stored in browser memory for preview in the current session. Max 512 KB.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-control border border-border bg-surface px-3 py-1.5 text-xs font-medium text-ink-primary hover:bg-canvas">
                <Upload className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Upload logo</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoUpload}
                  className="sr-only"
                />
              </label>
              {draft.organization.logoDataUrl ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => updateSection('organization', 'logoDataUrl', '')}
                >
                  Remove
                </Button>
              ) : null}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* B. Financial & Regional Settings */}
      <Card>
        <CardHeader action={<Globe className="h-4 w-4 text-ink-secondary" strokeWidth={1.5} />}>
          <CardTitle>Financial & regional settings</CardTitle>
          <CardDescription>
            Currency display standards and default timezone (preserves historical dates and
            group-level timezone overrides)
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Input
              label="Primary currency"
              value={`${draft.financial.currency} (${draft.financial.currencyLocale})`}
              disabled
              hint="INR formatting via en-IN locale"
            />
            <Select
              label="Application timezone"
              value={draft.financial.applicationTimezone}
              error={errors.applicationTimezone}
              onChange={(e) => updateSection('financial', 'applicationTimezone', e.target.value)}
              options={VALID_TIMEZONES.map((tz) => ({ value: tz, label: tz }))}
            />
            <Select
              label="Date display format"
              value={draft.financial.dateDisplayFormat}
              error={errors.dateDisplayFormat}
              onChange={(e) => updateSection('financial', 'dateDisplayFormat', e.target.value)}
              options={VALID_DATE_FORMATS.map((fmt) => ({ value: fmt, label: fmt }))}
            />
            <div className="flex items-end">
              <div className="w-full">
                <ToggleRow
                  id="show-paise-decimals"
                  label="Show paise decimals"
                  checked={draft.financial.showPaiseDecimals}
                  onChange={(val) => updateSection('financial', 'showPaiseDecimals', val)}
                />
              </div>
            </div>
          </div>

          <p className="text-xs text-ink-secondary">
            Historical transaction dates and chit-group timezone rules remain unchanged when
            updating the default display timezone.
          </p>
        </CardContent>
      </Card>

      {/* C. Receipt Settings */}
      <Card>
        <CardHeader action={<Receipt className="h-4 w-4 text-ink-secondary" strokeWidth={1.5} />}>
          <CardTitle>Receipt settings</CardTitle>
          <CardDescription>
            Applies to newly issued receipts only; previously issued receipt numbers remain
            immutable
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Input
              label="Receipt prefix"
              value={draft.receipt.receiptPrefix}
              error={errors.receiptPrefix}
              hint={`Next format preview: ${
                String(draft.receipt.receiptPrefix || 'RCPT')
                  .toUpperCase()
                  .replace(/[^A-Z0-9]/g, '') || 'RCPT'
              }-2612-0XX`}
              onChange={(e) =>
                updateSection('receipt', 'receiptPrefix', e.target.value.toUpperCase())
              }
            />
            <Select
              label="Print paper size"
              value={draft.receipt.printPaperSize}
              onChange={(e) => updateSection('receipt', 'printPaperSize', e.target.value)}
              options={[
                { value: 'A4', label: 'A4 (Standard)' },
                { value: 'A5', label: 'A5 (Compact voucher)' },
                { value: 'Letter', label: 'Letter' },
              ]}
            />
            <div className="flex items-end">
              <div className="w-full">
                <ToggleRow
                  id="show-org-address-receipt"
                  label="Print organization address"
                  checked={draft.receipt.showOrgAddressOnReceipt}
                  onChange={(val) => updateSection('receipt', 'showOrgAddressOnReceipt', val)}
                />
              </div>
            </div>
          </div>

          <Input
            label="Receipt footer declaration"
            value={draft.receipt.footerText}
            onChange={(e) => updateSection('receipt', 'footerText', e.target.value)}
          />
        </CardContent>
      </Card>

      {/* D. Notification Preferences */}
      <Card>
        <CardHeader action={<Bell className="h-4 w-4 text-ink-secondary" strokeWidth={1.5} />}>
          <CardTitle>Notification preferences (Mock mode)</CardTitle>
          <CardDescription>
            Configure default channel and reminder category toggles for simulated queue creation
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-control border border-[#F3DFB5] bg-status-warning-bg px-3.5 py-2.5 text-xs text-[#8F6210]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
            <p className="leading-4">
              Live SMS (MSG91) and WhatsApp Business API delivery are not active yet. Saving these
              preferences updates frontend simulation defaults only.
            </p>
          </div>

          <div className="max-w-xs">
            <Select
              label="Preferred default channel"
              value={draft.notifications.defaultChannel}
              onChange={(e) => updateSection('notifications', 'defaultChannel', e.target.value)}
              options={[
                { value: 'SMS', label: 'SMS (Simulated)' },
                { value: 'WhatsApp', label: 'WhatsApp (Simulated)' },
              ]}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <ToggleRow
              id="ntf-upcoming"
              label="Upcoming installment reminders"
              description="Allow queueing due-date advance reminders"
              checked={draft.notifications.enableUpcomingDue}
              onChange={(val) => updateSection('notifications', 'enableUpcomingDue', val)}
            />
            <ToggleRow
              id="ntf-overdue"
              label="Overdue follow-up reminders"
              description="Allow queueing overdue balance escalations"
              checked={draft.notifications.enableOverdue}
              onChange={(val) => updateSection('notifications', 'enableOverdue', val)}
            />
            <ToggleRow
              id="ntf-payment"
              label="Payment confirmation templates"
              description="Enable receipt notice generation in mock queue"
              checked={draft.notifications.enablePaymentConfirmation}
              onChange={(val) => updateSection('notifications', 'enablePaymentConfirmation', val)}
            />
            <ToggleRow
              id="ntf-auction-payout"
              label="Auction & payout updates"
              description="Allow auction announcement and payout release templates"
              checked={draft.notifications.enableAuctionUpdates}
              onChange={(val) => {
                updateSection('notifications', 'enableAuctionUpdates', val);
                updateSection('notifications', 'enablePayoutUpdates', val);
              }}
            />
          </div>
        </CardContent>
      </Card>

      {/* E. Application Preferences */}
      <Card>
        <CardHeader action={<Sliders className="h-4 w-4 text-ink-secondary" strokeWidth={1.5} />}>
          <CardTitle>Application preferences</CardTitle>
          <CardDescription>
            Table pagination size, default dashboard period, and confirmation safeguards
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Select
            label="Default dashboard period"
            value={draft.preferences.dashboardDefaultPeriod}
            onChange={(e) => updateSection('preferences', 'dashboardDefaultPeriod', e.target.value)}
            options={[
              { value: '2026-12', label: 'December 2026 (Current cycle)' },
              { value: '2026-11', label: 'November 2026' },
            ]}
          />
          <Input
            label="Table page size (5–50 rows)"
            type="number"
            min={5}
            max={50}
            value={draft.preferences.tablePageSize}
            error={errors.tablePageSize}
            onChange={(e) =>
              updateSection('preferences', 'tablePageSize', Number(e.target.value))
            }
          />
          <div className="flex items-end">
            <div className="w-full">
              <ToggleRow
                id="pref-confirm-payment"
                label="Confirm summary before payment"
                checked={draft.preferences.requireConfirmationOnPayment}
                onChange={(val) =>
                  updateSection('preferences', 'requireConfirmationOnPayment', val)
                }
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* F. Data & Safety Information */}
      <Card>
        <CardHeader action={<Database className="h-4 w-4 text-ink-secondary" strokeWidth={1.5} />}>
          <CardTitle>Data & safety notice</CardTitle>
          <CardDescription>
            In-memory session storage notice & production readiness
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-xs leading-5 text-ink-secondary">
          <div className="rounded-control border border-[#F6D0D0] bg-status-danger-bg px-4 py-3 text-[#B33939]">
            <p className="font-semibold">
              In-memory session active — do not use for live monetary records yet
            </p>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              <li>
                All members, groups, installment schedules, payment allocations, reversals,
                auctions, dividends, payouts, and audit logs live in browser memory during this
                local preview.
              </li>
              <li>
                Refreshing or closing the browser tab resets in-memory session modifications back to
                seeded demo fixtures.
              </li>
              <li>
                No persistent database backup or background message queue is active yet; persistent
                database storage and gateway dispatch require server integration.
              </li>
            </ul>
          </div>
          <div
            className={cn(
              'flex items-center justify-between rounded-control border border-border bg-canvas px-4 py-3'
            )}
          >
            <span>Uncommitted changes status</span>
            <span className="font-medium text-ink-primary">
              {dirty ? 'Unsaved draft edits pending' : 'Synchronized with active mock state'}
            </span>
          </div>
        </CardContent>
      </Card>
    </form>
  );
}
