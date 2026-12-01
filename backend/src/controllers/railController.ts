import type { Request, Response } from 'express';
import type { RailAlertToIncidentInput, RailAlertToWorkOrderInput, UpdateRailAlertInput } from '@apex/shared';
import { actorOf } from '../middleware/actor';
import { input } from '../middleware/validate';
import { broadcast, type ControllerDeps } from './context';

type IdParams = { id: string };

export function railController(deps: ControllerDeps) {
  const { rail } = deps.services;
  return {
    board: async (_req: Request, res: Response) => {
      res.json(await rail.board());
    },
    updateAlert: async (_req: Request, res: Response) => {
      const { body, params } = input<UpdateRailAlertInput, unknown, IdParams>(res);
      const alert = await rail.updateAlert(params.id, body, actorOf(res));
      broadcast(deps, res, { entity: 'rail_alert', action: 'updated', id: alert.id });
      res.json(alert);
    },
    createWorkOrder: async (_req: Request, res: Response) => {
      const { body, params } = input<RailAlertToWorkOrderInput, unknown, IdParams>(res);
      const result = await rail.createWorkOrder(params.id, body, actorOf(res));
      broadcast(deps, res, { entity: 'rail_alert', action: 'updated', id: params.id });
      broadcast(deps, res, { entity: 'work_order', action: 'created', id: result.workOrder.id, label: result.workOrder.number });
      res.status(201).json(result);
    },
    createIncident: async (_req: Request, res: Response) => {
      const { body, params } = input<RailAlertToIncidentInput, unknown, IdParams>(res);
      const result = await rail.createIncident(params.id, body, actorOf(res));
      broadcast(deps, res, { entity: 'rail_alert', action: 'updated', id: params.id });
      broadcast(deps, res, { entity: 'incident', action: 'created', id: result.incident.id, label: result.incident.number });
      res.status(201).json(result);
    },
  };
}
