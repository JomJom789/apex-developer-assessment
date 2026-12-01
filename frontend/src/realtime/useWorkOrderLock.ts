import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LOCK_HEARTBEAT_MS, type LockInfo, type LockResource, type LockScope, type LockTarget } from '@apex/shared';
import { useToast } from '../components/Toast';
import { useSession } from '../lib/session';
import { lockKey, useRealtime } from './RealtimeProvider';

export interface EditLock {
  /** Current holder (anyone), or null. */
  lock: LockInfo | null;
  /** True when this tab holds the lock. */
  mine: boolean;
  /** Holder when it is someone else — show the badge and disable editing. */
  heldByOther: LockInfo | null;
  /** Try to start editing. Resolves false (with the holder) if someone else got there first. */
  acquire: () => Promise<{ ok: boolean; heldBy?: LockInfo }>;
  release: () => void;
  available: boolean;
}
/** @deprecated name kept for existing imports */
export type WorkOrderLock = EditLock;

/**
 * Edit lock for one item (any resource). While held: sends heartbeats so it
 * doesn't expire, and releases on unmount (closing the form, navigating away)
 * so the badge never gets stuck for other users. The server also releases it
 * after a successful save.
 */
export function useEditLock(resource: LockResource, entityId: string, scope: LockScope = 'details'): EditLock {
  const rt = useRealtime();
  // Destructure the stable callbacks: `rt` itself changes on every lock update,
  // and depending on it would re-run (and release in) the cleanup below.
  const { acquire: rtAcquire, release: rtRelease, heartbeat: rtHeartbeat } = rt;
  const { clientId } = useSession();
  const target = useMemo<LockTarget>(() => ({ resource, entityId, scope }), [resource, entityId, scope]);
  const lock = rt.locks.get(lockKey(target)) ?? null;
  const mine = !!lock && lock.clientId === clientId;
  const mineRef = useRef(mine);
  mineRef.current = mine;

  useEffect(() => {
    if (!mine) return;
    const t = setInterval(() => rtHeartbeat(target), LOCK_HEARTBEAT_MS);
    return () => clearInterval(t);
  }, [mine, rtHeartbeat, target]);

  // Release on unmount if still held.
  useEffect(
    () => () => {
      if (mineRef.current) rtRelease(target);
    },
    [rtRelease, target],
  );

  const acquire = useCallback(async () => {
    const res = await rtAcquire(target);
    if (res.ok) return { ok: true };
    return { ok: false, heldBy: res.heldBy };
  }, [rtAcquire, target]);

  const release = useCallback(() => rtRelease(target), [rtRelease, target]);

  return {
    lock,
    mine,
    heldByOther: lock && !mine ? lock : null,
    acquire,
    release,
    available: rt.status === 'live',
  };
}

/** Work-order section lock (`details` or `parts`). */
export function useWorkOrderLock(workOrderId: string, scope: LockScope): EditLock {
  return useEditLock('work_order', workOrderId, scope);
}

/** Every active lock on one item (all scopes), for list / card / drawer badges. */
export function useEntityLocks(resource: LockResource, entityId: string): LockInfo[] {
  const { locks } = useRealtime();
  const scopes: LockScope[] = resource === 'work_order' ? ['details', 'parts'] : ['details'];
  return scopes.map((scope) => locks.get(lockKey({ resource, entityId, scope }))).filter((l): l is LockInfo => !!l);
}

/** Locks for a work order (both scopes). */
export function useWorkOrderLocks(workOrderId: string): LockInfo[] {
  return useEntityLocks('work_order', workOrderId);
}

/** The lock someone ELSE holds on this item (one scope, or any scope), or null. */
export function useLockedByOther(resource: LockResource, entityId: string | undefined, onlyScope?: LockScope): LockInfo | null {
  const { locks } = useRealtime();
  const { clientId } = useSession();
  if (!entityId) return null;
  const scopes: LockScope[] = onlyScope ? [onlyScope] : resource === 'work_order' ? ['details', 'parts'] : ['details'];
  for (const scope of scopes) {
    const l = locks.get(lockKey({ resource, entityId, scope }));
    if (l && l.clientId !== clientId) return l;
  }
  return null;
}

/**
 * For edit forms: take the lock when the form opens. If someone else is already
 * editing (or the live connection is down), tell the user and close the form, so
 * two people never edit the same item at once. Returns `ready` once locked.
 */
export function useEditSession(
  resource: LockResource,
  entityId: string | undefined,
  { label, onDenied, enabled = true }: { label: string; onDenied: () => void; enabled?: boolean },
) {
  const toast = useToast();
  const lock = useEditLock(resource, entityId ?? '', 'details');
  const [ready, setReady] = useState(!enabled || !entityId);
  const deniedRef = useRef(onDenied);
  deniedRef.current = onDenied;

  useEffect(() => {
    if (!enabled || !entityId) return;
    let cancelled = false;
    void lock.acquire().then((r) => {
      if (cancelled) return;
      if (r.ok) setReady(true);
      else {
        toast({
          tone: 'error',
          message: r.heldBy
            ? `${r.heldBy.userName} is already editing ${label}. You can edit it once they save.`
            : 'Live connection unavailable, so editing is paused to avoid conflicts. Try again in a moment.',
        });
        deniedRef.current();
      }
    });
    return () => {
      cancelled = true;
    };
    // Acquire once per opened item.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, entityId]);

  return { ready, lock };
}
