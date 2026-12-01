import type { Request, Response } from 'express';
import type { LockResource } from '@apex/shared';
import { actorOf } from '../middleware/actor';
import { input } from '../middleware/validate';
import type { CatalogService } from '../services/catalogService';
import { broadcast, endEditSession, toListQuery, type ControllerDeps } from './context';

type IdParams = { id: string };

/**
 * Generic CRUD controller for master data. Each resource maps to the
 * matching CatalogService methods, so parts/units/customers share one
 * well-tested code path.
 */
interface CrudService<T, C, U> {
  page: (q: ReturnType<typeof toListQuery>) => Promise<unknown>;
  get: (id: string) => Promise<T>;
  create: (data: C, actor: ReturnType<typeof actorOf>) => Promise<T>;
  update: (id: string, data: U, actor: ReturnType<typeof actorOf>) => Promise<T>;
  remove: (id: string, actor: ReturnType<typeof actorOf>) => Promise<T>;
}

function crudController<T extends { id: string }, C, U>(
  deps: ControllerDeps,
  entity: Extract<LockResource, 'part' | 'unit' | 'customer'>,
  filterKeys: string[],
  svc: CrudService<T, C, U>,
) {
  return {
    list: async (_req: Request, res: Response) => {
      res.json(await svc.page(toListQuery(input<unknown, Record<string, unknown>>(res).query, filterKeys)));
    },
    get: async (_req: Request, res: Response) => {
      res.json(await svc.get(input<unknown, unknown, IdParams>(res).params.id));
    },
    create: async (_req: Request, res: Response) => {
      const row = await svc.create(input<C>(res).body, actorOf(res));
      broadcast(deps, res, { entity, action: 'created', id: row.id });
      res.status(201).json(row);
    },
    update: async (_req: Request, res: Response) => {
      const { body, params } = input<U, unknown, IdParams>(res);
      const row = await svc.update(params.id, body, actorOf(res));
      endEditSession(deps, res, entity, params.id);
      broadcast(deps, res, { entity, action: 'updated', id: row.id });
      res.json(row);
    },
    remove: async (_req: Request, res: Response) => {
      const row = await svc.remove(input<unknown, unknown, IdParams>(res).params.id, actorOf(res));
      deps.locks.releaseEntity(entity, row.id);
      broadcast(deps, res, { entity, action: 'deleted', id: row.id });
      res.json(row);
    },
  };
}

export function catalogControllers(deps: ControllerDeps) {
  const c: CatalogService = deps.services.catalog;
  return {
    parts: crudController(deps, 'part', ['category'], {
      page: (q) => c.pageParts(q),
      get: (id) => c.getPart(id),
      create: (d, a) => c.createPart(d as never, a),
      update: (id, d, a) => c.updatePart(id, d as never, a),
      remove: (id, a) => c.deletePart(id, a),
    }),
    units: crudController(deps, 'unit', ['type', 'customerId'], {
      page: (q) => c.pageUnits(q),
      get: (id) => c.getUnit(id),
      create: (d, a) => c.createUnit(d as never, a),
      update: (id, d, a) => c.updateUnit(id, d as never, a),
      remove: (id, a) => c.deleteUnit(id, a),
    }),
    customers: crudController(deps, 'customer', [], {
      page: (q) => c.pageCustomers(q),
      get: (id) => c.getCustomer(id),
      create: (d, a) => c.createCustomer(d as never, a),
      update: (id, d, a) => c.updateCustomer(id, d as never, a),
      remove: (id, a) => c.deleteCustomer(id, a),
    }),
  };
}
