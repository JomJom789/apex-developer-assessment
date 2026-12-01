import { Eye, Pencil, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import type { LockResource } from '@apex/shared';
import { EntityLockBadges } from '../../realtime/LockBadge';
import { useLockedByOther } from '../../realtime/useWorkOrderLock';

interface Props {
  onView?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  /** Disable edit with a reason (e.g. someone else is editing, or no permission). */
  editDisabled?: string | false;
  deleteDisabled?: string | false;
  extra?: ReactNode;
  /**
   * Live edit lock for this item. While someone else edits it, edit and delete are
   * disabled (with who/why on hover) and a badge shows who is editing.
   */
  lock?: { resource: LockResource; id: string; badge?: boolean };
}

const btn = 'flex size-8 items-center justify-center rounded-md text-muted hover:bg-raised hover:text-fg disabled:opacity-30 disabled:hover:bg-transparent';

/** Standard view / edit / delete icon buttons shared by tables and cards. */
export function RowActions({ onView, onEdit, onDelete, editDisabled, deleteDisabled, extra, lock }: Props) {
  const resource = lock?.resource ?? 'work_order';
  // Editing needs the details lock free; deleting needs the whole item free.
  const editBlocker = useLockedByOther(resource, lock?.id, 'details');
  const anyBlocker = useLockedByOther(resource, lock?.id);
  const reason = (l: typeof anyBlocker) => (l ? `${l.userName} is editing this. It unlocks when they save.` : false);
  editDisabled = editDisabled || reason(editBlocker);
  deleteDisabled = deleteDisabled || reason(anyBlocker);
  const buttons = (
    <div className="flex items-center justify-end gap-0.5">
      {extra}
      {onView && (
        <button className={btn} onClick={onView} aria-label="View details" title="View details">
          <Eye className="size-4" />
        </button>
      )}
      {onEdit && (
        <button className={btn} onClick={onEdit} disabled={!!editDisabled} aria-label="Edit" title={editDisabled || 'Edit'}>
          <Pencil className="size-4" />
        </button>
      )}
      {onDelete && (
        <button
          className={`${btn} hover:text-apex`}
          onClick={onDelete}
          disabled={!!deleteDisabled}
          aria-label="Delete"
          title={deleteDisabled || 'Delete'}
        >
          <Trash2 className="size-4" />
        </button>
      )}
    </div>
  );
  if (!lock || lock.badge === false) return buttons;
  // Badge sits above the buttons so it never widens the row (and never pushes Edit off-screen).
  return (
    <div className="flex flex-col items-end gap-1">
      <EntityLockBadges resource={lock.resource} id={lock.id} />
      {buttons}
    </div>
  );
}
