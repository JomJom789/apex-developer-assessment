import { TriangleAlert } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button, ErrorNote } from '../ui';
import { Modal } from './Modal';

export interface ConfirmModalProps {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  tone?: 'danger' | 'default';
  onConfirm: () => Promise<unknown>;
  onClose: () => void;
}

/**
 * Reusable confirmation (delete and other irreversible actions).
 * Keeps itself open and shows the server's reason if the action fails
 * (e.g. "This part is used on work orders and cannot be deleted").
 */
export function ConfirmModal({ title, message, confirmLabel = 'Delete', tone = 'danger', onConfirm, onClose }: ConfirmModalProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      size="sm"
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={confirm} loading={busy} data-autofocus>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex gap-3">
        {tone === 'danger' && (
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-apex-soft text-apex">
            <TriangleAlert className="size-4" aria-hidden />
          </span>
        )}
        <div className="flex flex-col gap-3 text-sm text-muted">
          <div>{message}</div>
          <ErrorNote error={error} />
        </div>
      </div>
    </Modal>
  );
}
