import type { NextFunction, Request, Response } from 'express';
import type { LockResource, LockScope } from '@apex/shared';
import { AppError } from '../lib/errors';
import type { LockManager } from '../realtime/lockManager';
import { clientIdOf } from './actor';

const RESOURCE_LABEL: Record<LockResource, string> = {
  work_order: 'work order',
  incident: 'incident',
  part: 'part',
  unit: 'unit',
  customer: 'customer',
};

function what(resource: LockResource, scope: LockScope) {
  if (resource === 'work_order') return scope === 'parts' ? 'the part items of this work order' : 'the details of this work order';
  return `this ${RESOURCE_LABEL[resource]}`;
}

/**
 * Server-side enforcement of edit locks. If another person holds the lock on this
 * item (+ scope), the write is rejected with 423 Locked. The UI disables the
 * controls too, but the API never trusts the UI alone.
 */
export function requireLock(locks: LockManager, resource: LockResource, scope: LockScope = 'details') {
  return (req: Request, res: Response, next: NextFunction) => {
    const entityId = String(req.params.id);
    const blocker = locks.blocker({ resource, entityId, scope }, clientIdOf(res));
    if (blocker) {
      return next(
        new AppError(423, 'locked', `${blocker.userName} is editing ${what(resource, scope)}. Try again once they save.`, {
          lock: blocker,
        }),
      );
    }
    next();
  };
}

/** Requires every scope of an item to be free (used for deletes). */
export function requireAllLocks(locks: LockManager, resource: LockResource) {
  const scopes: LockScope[] = resource === 'work_order' ? ['details', 'parts'] : ['details'];
  const guards = scopes.map((s) => requireLock(locks, resource, s));
  return (req: Request, res: Response, next: NextFunction) => {
    let i = 0;
    const step = (err?: unknown) => (err || i >= guards.length ? next(err) : guards[i++](req, res, step));
    step();
  };
}
