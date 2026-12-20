import { useEffect, useState } from 'react';
import { Button, Input, Modal, Select, useToast } from '../ui';
import { validateMemberForm } from '../../domain/memberGroupValidation';

const STATUS_OPTIONS = [
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
];

export function MemberFormModal({
  open,
  onClose,
  member = null,
  existingMembers = [],
  onSave,
}) {
  const { addToast } = useToast();
  const isEditing = Boolean(member);

  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    alternatePhone: '',
    address: '',
    notes: '',
    status: 'active',
  });
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (!open) return;
    if (member) {
      setForm({
        fullName: member.fullName || '',
        phone: member.phone || '',
        alternatePhone: member.alternatePhone || '',
        address: member.address || '',
        notes: member.notes || '',
        status: member.status || 'active',
      });
    } else {
      setForm({
        fullName: '',
        phone: '',
        alternatePhone: '',
        address: '',
        notes: '',
        status: 'active',
      });
    }
    setErrors({});
  }, [open, member]);

  function handleChange(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined, form: undefined }));
  }

  function handleSubmit(event) {
    event.preventDefault();
    const validationErrors = validateMemberForm(form, existingMembers, member?.id || null);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    try {
      const saved = onSave(form);
      addToast({
        title: isEditing ? `Member updated (${saved.id})` : `Member added (${saved.id})`,
        description: `${saved.fullName} · ${saved.phone}`,
        variant: 'success',
      });
      onClose();
    } catch (err) {
      setErrors({ form: err.message || 'Unable to save member record.' });
      addToast({
        title: 'Could not save member',
        description: err.message || 'Review the highlighted fields and try again.',
        variant: 'danger',
      });
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? `Edit member · ${member.id}` : 'Add member'}
      description={
        isEditing
          ? 'Update member contact details and status. Historical ledger entries remain intact.'
          : 'Register a member with a verified unique phone number before assigning to chit groups.'
      }
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="member-form">
            {isEditing ? 'Save changes' : 'Add member'}
          </Button>
        </>
      }
    >
      <form id="member-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {errors.form ? (
          <div className="rounded-control border border-[#F6D0D0] bg-status-danger-bg px-3 py-2 text-xs font-medium text-[#B33939]">
            {errors.form}
          </div>
        ) : null}

        <Input
          label="Full name"
          required
          value={form.fullName}
          onChange={(e) => handleChange('fullName', e.target.value)}
          error={errors.fullName}
          placeholder="e.g. Rajeshwari Venkataraman"
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Phone number"
            required
            type="tel"
            value={form.phone}
            onChange={(e) => handleChange('phone', e.target.value)}
            error={errors.phone}
            hint="10-digit Indian mobile (normalized to +91)"
            placeholder="98450 21490"
          />

          <Input
            label="Alternate contact"
            type="tel"
            value={form.alternatePhone}
            onChange={(e) => handleChange('alternatePhone', e.target.value)}
            error={errors.alternatePhone}
            placeholder="Optional secondary number"
          />
        </div>

        <Input
          label="Address"
          value={form.address}
          onChange={(e) => handleChange('address', e.target.value)}
          error={errors.address}
          placeholder="Street, area, city, PIN code"
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            label="Member status"
            value={form.status}
            onChange={(e) => handleChange('status', e.target.value)}
            options={STATUS_OPTIONS}
            hint={
              form.status === 'inactive'
                ? 'Inactive members keep history but cannot join new groups.'
                : undefined
            }
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="member-notes" className="text-[13px] font-medium text-ink-primary">
            Admin notes
          </label>
          <textarea
            id="member-notes"
            rows={2}
            value={form.notes}
            onChange={(e) => handleChange('notes', e.target.value)}
            placeholder="Optional reminder preference or reference notes"
            className="w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
          />
        </div>
      </form>
    </Modal>
  );
}
