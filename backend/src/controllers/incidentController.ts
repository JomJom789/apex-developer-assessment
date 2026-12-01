import type { Request, Response } from 'express';
import type {
  ConvertIncidentInput,
  CreateIncidentInput,
  IncidentListQuery,
  UpdateIncidentInput,
} from '@apex/shared';
import { actorOf } from '../middleware/actor';
import { input } from '../middleware/validate';
import { broadcast, endEditSession, toListQuery, type ControllerDeps } from './context';

type IdParams = { id: string };

export function incidentController(deps: ControllerDeps) {
  const { incidents } = deps.services;

  return {
    list: async (_req: Request, res: Response) => {
      const { query } = input<unknown, IncidentListQuery>(res);
      res.json(await incidents.page(toListQuery(query, ['status', 'priority', 'issueType'])));
    },

    get: async (_req: Request, res: Response) => {
      res.json(await incidents.get(input<unknown, unknown, IdParams>(res).params.id));
    },

    create: async (_req: Request, res: Response) => {
      const detail = await incidents.create(input<CreateIncidentInput>(res).body, actorOf(res));
      broadcast(deps, res, { entity: 'incident', action: 'created', id: detail.incident.id, label: detail.incident.number });
      res.status(201).json(detail);
    },

    update: async (_req: Request, res: Response) => {
      const { body, params } = input<UpdateIncidentInput, unknown, IdParams>(res);
      const detail = await incidents.update(params.id, body, actorOf(res));
      endEditSession(deps, res, 'incident', params.id);
      broadcast(deps, res, { entity: 'incident', action: 'updated', id: params.id, label: detail.incident.number });
      res.json(detail);
    },

    remove: async (_req: Request, res: Response) => {
      const { params } = input<unknown, unknown, IdParams>(res);
      const incident = await incidents.remove(params.id, actorOf(res));
      deps.locks.releaseEntity('incident', params.id);
      broadcast(deps, res, { entity: 'incident', action: 'deleted', id: params.id, label: incident.number });
      res.json(incident);
    },

    /** OTR -> Shop hand-off. */
    convert: async (_req: Request, res: Response) => {
      const { body, params } = input<ConvertIncidentInput, unknown, IdParams>(res);
      const result = await incidents.convertToWorkOrder(params.id, body, actorOf(res));
      broadcast(deps, res, { entity: 'incident', action: 'updated', id: params.id, label: result.incident.number });
      broadcast(deps, res, { entity: 'work_order', action: 'created', id: result.workOrder.id, label: result.workOrder.number });
      res.status(201).json(result);
    },
  };
}
