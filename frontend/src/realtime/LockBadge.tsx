import { cn as clsx } from '../lib/cn';
import { PencilLine } from 'lucide-react';
import type { LockInfo, LockResource } from '@apex/shared';
import { ROLE_LABEL } from '@apex/shared';
import { useEffect } from 'react';
import { useSession } from '../lib/session';
import { markMilestone } from '../onboarding/milestones';
import { useEntityLocks } from './useWorkOrderLock';

/** What is being edited, in plain words. */
function subject(lock: LockInfo): string {
  if (lock.resource === 'work_order') return lock.scope === 'parts' ? 'part items' : 'details';
  return '';
}

/**
 * Live "Alex is editing" badge. Everyone else sees amber (hands off: it is locked);
 * the editor sees their own badge in the brand colour. It disappears for everyone
 * as soon as the editor saves or cancels.
 */
export function LockBadge({ lock, compact = false }: { lock: LockInfo; compact?: boolean }) {
  const { clientId } = useSession();
  const isMe = lock.clientId === clientId;
  // Seeing someone else's live badge completes the "collaboration" checklist task.
  useEffect(() => {
    if (!isMe) markMilestone('collab_seen');
  }, [isMe]);
  const first = lock.userName.split(' ')[0];
  const what = subject(lock);
  const text = isMe ? `You're editing${what ? ` ${what}` : ''}` : `${first} is editing${what ? ` ${what}` : ''}`;
  return (
    <span
      role="status"
      title={`${lock.userName} (${ROLE_LABEL[lock.role]}) started editing at ${new Date(lock.acquiredAt).toLocaleTimeString()}${isMe ? '' : '. Locked until they save.'}`}
      className={clsx(
        'inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full border px-2 text-xs font-medium whitespace-nowrap',
        isMe ? 'border-brand/30 bg-brand-soft text-brand-strong' : 'border-amber/40 bg-amber-soft text-amber',
      )}
    >
      <span className="relative flex size-2" aria-hidden>
        <span className={clsx('absolute inline-flex size-full animate-ping rounded-full opacity-60', isMe ? 'bg-brand' : 'bg-amber')} />
        <span className={clsx('relative inline-flex size-2 rounded-full', isMe ? 'bg-brand' : 'bg-amber')} />
      </span>
      {compact ? (
        <>
          <PencilLine className="size-3" aria-hidden />
          {isMe ? 'You' : first}
          {lock.resource === 'work_order' && <> · {lock.scope === 'details' ? 'details' : 'parts'}</>}
        </>
      ) : (
        text
      )}
    </span>
  );
}

/** Badges for every active lock on an item (table rows, cards, drawers). */
export function EntityLockBadges({ resource, id, compact = true }: { resource: LockResource; id: string; compact?: boolean }) {
  const locks = useEntityLocks(resource, id);
  if (!locks.length) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {locks.map((l) => (
        <LockBadge key={l.scope} lock={l} compact={compact} />
      ))}
    </span>
  );
}

/** Badges for every active lock on a work order (used in table rows and cards). */
export function WorkOrderLockBadges({ workOrderId }: { workOrderId: string }) {
  return <EntityLockBadges resource="work_order" id={workOrderId} />;
}
