import { Router } from 'express';
import {
  createWorkOrderSchema,
  idParamSchema,
  partItemInputSchema,
  partItemParamSchema,
  updatePartItemSchema,
  updateWorkOrderSchema,
  workOrderListQuerySchema,
} from '@apex/shared';
import { workOrderController } from '../controllers/workOrderController';
import type { ControllerDeps } from '../controllers/context';
import { requireAllLocks, requireLock } from '../middleware/lockGuard';
import { validate } from '../middleware/validate';

export function workOrderRoutes(deps: ControllerDeps) {
  const r = Router();
  const c = workOrderController(deps);
  const detailsLock = requireLock(deps.locks, 'work_order', 'details');
  const partsLock = requireLock(deps.locks, 'work_order', 'parts');

  r.get('/', validate({ query: workOrderListQuerySchema }), c.list);
  r.post('/', validate({ body: createWorkOrderSchema }), c.create);
  r.get('/:id', validate({ params: idParamSchema }), c.get);
  r.patch('/:id', validate({ params: idParamSchema, body: updateWorkOrderSchema }), detailsLock, c.update);
  r.delete('/:id', validate({ params: idParamSchema }), requireAllLocks(deps.locks, 'work_order'), c.remove);

  // Part items: separate resource + separate lock, so they can be edited concurrently with details.
  r.post('/:id/parts', validate({ params: idParamSchema, body: partItemInputSchema }), partsLock, c.addItem);
  r.patch('/:id/parts/:itemId', validate({ params: partItemParamSchema, body: updatePartItemSchema }), partsLock, c.updateItem);
  r.delete('/:id/parts/:itemId', validate({ params: partItemParamSchema }), partsLock, c.removeItem);
  return r;
}
