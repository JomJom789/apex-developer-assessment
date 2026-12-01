import { can, type Actor, type Permission } from '@apex/shared';
import { ForbiddenError } from '../lib/errors';

export function assertCan(actor: Actor, permission: Permission): void {
  if (!can(actor.role, permission)) throw new ForbiddenError();
}
