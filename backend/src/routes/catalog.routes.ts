import { Router, type RequestHandler } from 'express';
import type { ZodType } from 'zod';
import {
  customerListQuerySchema,
  customerSchema,
  idParamSchema,
  partListQuerySchema,
  partSchema,
  unitListQuerySchema,
  unitSchema,
  updateCustomerSchema,
  updatePartSchema,
  updateUnitSchema,
} from '@apex/shared';
import { catalogControllers } from '../controllers/catalogController';
import type { ControllerDeps } from '../controllers/context';
import type { LockResource } from '@apex/shared';
import type { LockManager } from '../realtime/lockManager';
import { requireLock } from '../middleware/lockGuard';
import { validate } from '../middleware/validate';

interface Crud {
  list: RequestHandler;
  get: RequestHandler;
  create: RequestHandler;
  update: RequestHandler;
  remove: RequestHandler;
}

function crudRouter(c: Crud, s: { list: ZodType; create: ZodType; update: ZodType }, locks: LockManager, resource: LockResource) {
  const r = Router();
  // Nobody else may change or delete an item while someone is editing it.
  const locked = requireLock(locks, resource);
  r.get('/', validate({ query: s.list }), c.list);
  r.post('/', validate({ body: s.create }), c.create);
  r.get('/:id', validate({ params: idParamSchema }), c.get);
  r.patch('/:id', validate({ params: idParamSchema, body: s.update }), locked, c.update);
  r.delete('/:id', validate({ params: idParamSchema }), locked, c.remove);
  return r;
}

export function catalogRoutes(deps: ControllerDeps) {
  const c = catalogControllers(deps);
  return {
    parts: crudRouter(c.parts, { list: partListQuerySchema, create: partSchema, update: updatePartSchema }, deps.locks, 'part'),
    units: crudRouter(c.units, { list: unitListQuerySchema, create: unitSchema, update: updateUnitSchema }, deps.locks, 'unit'),
    customers: crudRouter(c.customers, { list: customerListQuerySchema, create: customerSchema, update: updateCustomerSchema }, deps.locks, 'customer'),
  };
}
