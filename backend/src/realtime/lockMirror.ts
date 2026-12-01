import type { SupabaseClient } from '@supabase/supabase-js';
import type { LockInfo, LockTarget } from '@apex/shared';
import type { LockManager } from './lockManager';

/**
 * Mirrors live edit locks into Supabase (`public.edit_locks`) so the lock status
 * of every item is visible in the database:
 *   someone starts editing  -> row inserted (who, since when, expires at)
 *   heartbeat               -> expires_at extended
 *   saved / cancelled / expired / disconnected -> row deleted
 *
 * The in-memory LockManager stays the source of truth (fast, works without a DB);
 * writes here are ordered per lock and never block a request. On startup old rows
 * are cleared: a restarted server has no connected editors, so they are stale.
 */
export function mirrorLocksToSupabase(locks: LockManager, admin: SupabaseClient, log: (msg: string) => void = console.warn) {
  const queues = new Map<string, Promise<void>>();
  const key = (t: LockTarget) => `${t.resource}:${t.entityId}:${t.scope}`;

  /** Run writes for the same lock one after another (acquire then release must not swap). */
  const enqueue = (t: LockTarget, write: () => PromiseLike<{ error: { message: string } | null }>) => {
    const k = key(t);
    const next = (queues.get(k) ?? Promise.resolve())
      .then(() => write())
      .then(({ error }) => {
        if (error) log(`[locks] Supabase mirror: ${error.message}`);
      })
      .catch((e: unknown) => log(`[locks] Supabase mirror: ${e instanceof Error ? e.message : String(e)}`))
      .finally(() => {
        if (queues.get(k) === next) queues.delete(k);
      });
    queues.set(k, next);
  };

  const row = (l: LockInfo) => ({
    resource: l.resource,
    entity_id: l.entityId,
    scope: l.scope,
    client_id: l.clientId,
    user_id: l.userId ?? null,
    user_name: l.userName,
    role: l.role,
    acquired_at: l.acquiredAt,
    expires_at: l.expiresAt,
  });

  const ready = admin
    .from('edit_locks')
    .delete()
    .gte('acquired_at', '1970-01-01')
    .then(({ error }) => {
      if (error) log(`[locks] could not clear stale edit_locks (run the latest migration?): ${error.message}`);
    });

  locks.onChange(({ lock, ...target }) => {
    void ready.then(() =>
      enqueue(target, () =>
        lock
          ? admin.from('edit_locks').upsert(row(lock), { onConflict: 'resource,entity_id,scope' })
          : admin.from('edit_locks').delete().match({ resource: target.resource, entity_id: target.entityId, scope: target.scope }),
      ),
    );
  });

  locks.onRenew((lock) => {
    void ready.then(() =>
      enqueue(lock, () =>
        admin
          .from('edit_locks')
          .update({ expires_at: lock.expiresAt })
          .match({ resource: lock.resource, entity_id: lock.entityId, scope: lock.scope, client_id: lock.clientId }),
      ),
    );
  });

  return ready;
}
