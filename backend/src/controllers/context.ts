import type { AuthMode, DataChangedEvent, ListQuery, LockResource } from '@apex/shared';
import type { Response } from 'express';
import type { LockManager } from '../realtime/lockManager';
import type { Notifier } from '../realtime/notifier';
import type { Services } from '../services';
import { actorOf, clientIdOf } from '../middleware/actor';

/** Everything a controller needs, injected once at startup. */
export interface ControllerDeps {
  services: Services;
  notifier: Notifier;
  locks: LockManager;
  authMode: AuthMode;
}

/**
 * A successful save ends this user's editing session: release their lock so the
 * "is editing" badge disappears for everyone and others can edit again.
 */
export function endEditSession(deps: ControllerDeps, res: Response, resource: LockResource, entityId: string) {
  const clientId = clientIdOf(res);
  if (clientId) deps.locks.release({ resource, entityId, scope: 'details' }, clientId);
}

/** Broadcast a data change to every connected client (Socket.io). */
export function broadcast(
  deps: ControllerDeps,
  res: Response,
  e: Omit<DataChangedEvent, 'actor' | 'clientId'>,
) {
  deps.notifier.dataChanged({ ...e, actor: actorOf(res).name, clientId: clientIdOf(res) });
}

/** Turn a validated list query into the generic shape repositories accept. */
export function toListQuery(q: Record<string, unknown>, filterKeys: string[]): ListQuery {
  const filters: Record<string, string | undefined> = {};
  for (const k of filterKeys) filters[k] = q[k] === undefined ? undefined : String(q[k]);
  return {
    page: q.page as number,
    pageSize: q.pageSize as number,
    search: q.search as string | undefined,
    sort: q.sort as string,
    order: q.order as 'asc' | 'desc',
    filters,
  };
}
