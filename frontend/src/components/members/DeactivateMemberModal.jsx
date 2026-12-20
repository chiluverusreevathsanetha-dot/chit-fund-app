import { AlertTriangle } from 'lucide-react';
import { Button, Modal } from '../ui';

export function DeactivateMemberModal({
  open,
  onClose,
  member,
  activeGroupCount = 0,
  onConfirm,
}) {
  if (!member) return null;

  const isDeactivating = member.status === 'active';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isDeactivating ? 'Deactivate member' : 'Reactivate member'}
      description={`${member.fullName} (${member.id})`}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={isDeactivating ? 'danger' : 'primary'}
            onClick={() => {
              onConfirm(member);
              onClose();
            }}
          >
            {isDeactivating ? 'Deactivate member' : 'Reactivate member'}
          </Button>
        </>
      }
    >
      {isDeactivating ? (
        <div className="space-y-3">
          <div className="flex items-start gap-2.5 rounded-control border border-[#F3DFB5] bg-status-warning-bg px-3.5 py-2.5 text-xs text-[#8F6210]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
            <p className="leading-4">
              Deactivating prevents new chit group assignments. Existing historical payments,
              installment schedules, and {activeGroupCount} active group enrollment record(s) are
              preserved and never deleted.
            </p>
          </div>
          <p className="text-sm text-ink-secondary">
            You can reactivate {member.fullName} later at any time.
          </p>
        </div>
      ) : (
        <p className="text-sm leading-6 text-ink-secondary">
          Reactivating {member.fullName} restores Active status so they can be assigned to chit
          groups again.
        </p>
      )}
    </Modal>
  );
}
