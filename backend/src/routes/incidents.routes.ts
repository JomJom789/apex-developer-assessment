import { Router } from 'express';
import {
  convertIncidentSchema,
  createIncidentSchema,
  idParamSchema,
  incidentListQuerySchema,
  updateIncidentSchema,
} from '@apex/shared';
import { incidentController } from '../controllers/incidentController';
import type { ControllerDeps } from '../controllers/context';
import { requireLock } from '../middleware/lockGuard';
import { validate } from '../middleware/validate';

export function incidentRoutes(deps: ControllerDeps) {
  const r = Router();
  const c = incidentController(deps);
  // Nobody else may change an incident while someone is editing it.
  const locked = requireLock(deps.locks, 'incident');
  r.get('/', validate({ query: incidentListQuerySchema }), c.list);
  r.post('/', validate({ body: createIncidentSchema }), c.create);
  r.get('/:id', validate({ params: idParamSchema }), c.get);
  r.patch('/:id', validate({ params: idParamSchema, body: updateIncidentSchema }), locked, c.update);
  r.delete('/:id', validate({ params: idParamSchema }), locked, c.remove);
  r.post('/:id/convert', validate({ params: idParamSchema, body: convertIncidentSchema }), locked, c.convert);
  return r;
}
