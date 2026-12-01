import type { Request, Response } from 'express';
import type {
  CreateWorkOrderInput,
  PartItemInput,
  UpdatePartItemInput,
  UpdateWorkOrderInput,
  WorkOrderListQuery,
} from '@apex/shared';
import { actorOf } from '../middleware/actor';
import { input } from '../middleware/validate';
import { broadcast, toListQuery, type ControllerDeps, endEditSession } from './context';

type IdParams = { id: string };
type ItemParams = { id: string; itemId: string };

export function workOrderController(deps: ControllerDeps) {
  const { workOrders } = deps.services;

  return {
    list: async (_req: Request, res: Response) => {
      const { query } = input<unknown, WorkOrderListQuery>(res);
      res.json(await workOrders.page(toListQuery(query, ['status', 'priority', 'source'])));
    },

    get: async (_req: Request, res: Response) => {
      res.json(await workOrders.get(input<unknown, unknown, IdParams>(res).params.id));
    },

    create: async (_req: Request, res: Response) => {
      const wo = await workOrders.create(input<CreateWorkOrderInput>(res).body, actorOf(res));
      broadcast(deps, res, { entity: 'work_order', action: 'created', id: wo.id, label: wo.number });
      res.status(201).json(wo);
    },

    /** Details only. Guarded by the `details` lock (see routes). */
    update: async (_req: Request, res: Response) => {
      const { body, params } = input<UpdateWorkOrderInput, unknown, IdParams>(res);
      const wo = await workOrders.update(params.id, body, actorOf(res));
      // Saving the details ends this user's editing session -> clears the badge for others.
      endEditSession(deps, res, 'work_order', params.id);
      broadcast(deps, res, { entity: 'work_order', action: 'updated', id: wo.id, label: wo.number });
      res.json(wo);
    },

    remove: async (_req: Request, res: Response) => {
      const { params } = input<unknown, unknown, IdParams>(res);
      const wo = await workOrders.remove(params.id, actorOf(res));
      deps.locks.releaseEntity('work_order', params.id);
      broadcast(deps, res, { entity: 'work_order', action: 'deleted', id: wo.id, label: wo.number });
      res.json(wo);
    },

    /* ---------- Part items (guarded by the independent `parts` lock) ---------- */

    addItem: async (_req: Request, res: Response) => {
      const { body, params } = input<PartItemInput, unknown, IdParams>(res);
      const item = await workOrders.addPartItem(params.id, body, actorOf(res));
      broadcast(deps, res, { entity: 'work_order_part', action: 'created', id: item.id, workOrderId: params.id });
      res.status(201).json(item);
    },

    updateItem: async (_req: Request, res: Response) => {
      const { body, params } = input<UpdatePartItemInput, unknown, ItemParams>(res);
      const item = await workOrders.updatePartItem(params.id, params.itemId, body, actorOf(res));
      broadcast(deps, res, { entity: 'work_order_part', action: 'updated', id: item.id, workOrderId: params.id });
      res.json(item);
    },

    removeItem: async (_req: Request, res: Response) => {
      const { params } = input<unknown, unknown, ItemParams>(res);
      const item = await workOrders.removePartItem(params.id, params.itemId, actorOf(res));
      broadcast(deps, res, { entity: 'work_order_part', action: 'deleted', id: item.id, workOrderId: params.id });
      res.json(item);
    },
  };
}
