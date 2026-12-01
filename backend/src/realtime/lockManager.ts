import { LOCK_TTL_MS, type LockInfo, type LockResource, type LockScope, type LockTarget, type Role } from '@apex/shared';

export interface LockHolder {
  clientId: string;
  userId?: string;
  userName: string;
  role: Role;
}

export type AcquireResult = { ok: true; lock: LockInfo } | { ok: false; heldBy: LockInfo };

/** Fired when a lock appears or disappears (acquire, release, expiry) — drives the badges. */
type ChangeListener = (e: LockTarget & { lock: LockInfo | null }) => void;
/** Fired when a held lock is extended by a heartbeat (no badge change). */
type RenewListener = (lock: LockInfo) => void;

const SCOPES: LockScope[] = ['details', 'parts'];

/**
 * Soft edit locks for every editable item (work orders, incidents, parts, units,
 * customers). While someone edits an item, nobody else can change it: the UI shows
 * a badge and disables editing, and the API rejects other writers with 423.
 *
 * Work orders have two independent scopes — `details` and `parts` — so one person
 * can edit the details while another adds part items. A lock expires after
 * LOCK_TTL_MS without a heartbeat (closed tab, lost network), is released when the
 * holder's socket disconnects, and is released by the server after a successful save.
 *
 * Live state is in-process memory (one API instance per environment) and is mirrored
 * to Supabase (`edit_locks`) by SupabaseLockMirror so the status is visible there too.
 */
export class LockManager {
  private locks = new Map<string, LockInfo>();
  private listeners = new Set<ChangeListener>();
  private renewListeners = new Set<RenewListener>();
  private sweeper: NodeJS.Timeout | null = null;

  constructor(
    private readonly ttlMs = LOCK_TTL_MS,
    private readonly now: () => number = Date.now,
  ) {}

  private key(t: LockTarget) {
    return `${t.resource}:${t.entityId}:${t.scope}`;
  }

  onChange(listener: ChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onRenew(listener: RenewListener): () => void {
    this.renewListeners.add(listener);
    return () => this.renewListeners.delete(listener);
  }

  private emit(t: LockTarget, lock: LockInfo | null) {
    const target = { resource: t.resource, entityId: t.entityId, scope: t.scope };
    for (const l of this.listeners) l({ ...target, lock });
  }

  private expiry() {
    return new Date(this.now() + this.ttlMs).toISOString();
  }

  /** Current live lock, dropping it if expired. */
  get(t: LockTarget): LockInfo | null {
    const k = this.key(t);
    const lock = this.locks.get(k);
    if (!lock) return null;
    if (Date.parse(lock.expiresAt) <= this.now()) {
      this.locks.delete(k);
      this.emit(lock, null);
      return null;
    }
    return lock;
  }

  acquire(t: LockTarget, holder: LockHolder): AcquireResult {
    const current = this.get(t);
    if (current && current.clientId !== holder.clientId) return { ok: false, heldBy: current };
    const lock: LockInfo = {
      resource: t.resource,
      entityId: t.entityId,
      scope: t.scope,
      ...holder,
      acquiredAt: current?.acquiredAt ?? new Date(this.now()).toISOString(),
      expiresAt: this.expiry(),
    };
    this.locks.set(this.key(t), lock);
    if (current) for (const l of this.renewListeners) l(lock);
    else this.emit(t, lock);
    return { ok: true, lock };
  }

  heartbeat(t: LockTarget, clientId: string): boolean {
    const lock = this.get(t);
    if (!lock || lock.clientId !== clientId) return false;
    lock.expiresAt = this.expiry();
    for (const l of this.renewListeners) l(lock);
    return true;
  }

  release(t: LockTarget, clientId: string): boolean {
    const lock = this.get(t);
    if (!lock || lock.clientId !== clientId) return false;
    this.locks.delete(this.key(t));
    this.emit(t, null);
    return true;
  }

  /** Drop every lock on an item (e.g. it was deleted). */
  releaseEntity(resource: LockResource, entityId: string) {
    for (const scope of SCOPES) {
      const t = { resource, entityId, scope };
      if (this.locks.delete(this.key(t))) this.emit(t, null);
    }
  }

  releaseClient(clientId: string): number {
    let n = 0;
    for (const [k, lock] of this.locks) {
      if (lock.clientId === clientId) {
        this.locks.delete(k);
        this.emit(lock, null);
        n++;
      }
    }
    return n;
  }

  /**
   * Who blocks `clientId` from writing this item/scope? Null when it is free or
   * held by the same client. Used by the HTTP lock guard.
   */
  blocker(t: LockTarget, clientId: string | null): LockInfo | null {
    const lock = this.get(t);
    if (!lock) return null;
    return lock.clientId === clientId ? null : lock;
  }

  snapshot(): LockInfo[] {
    const out: LockInfo[] = [];
    for (const lock of [...this.locks.values()]) {
      if (this.get(lock)) out.push(lock);
    }
    return out;
  }

  /** Periodically expire stale locks so other users' badges clear on their own. */
  startSweeper(intervalMs = 10_000) {
    this.sweeper ??= setInterval(() => this.snapshot(), intervalMs);
    this.sweeper.unref?.();
  }

  stopSweeper() {
    if (this.sweeper) clearInterval(this.sweeper);
    this.sweeper = null;
  }
}
