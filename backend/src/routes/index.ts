import { Router } from 'express';
import {
  activityQuerySchema,
  idParamSchema,
  railAlertToIncidentSchema,
  railAlertToWorkOrderSchema,
  searchQuerySchema,
  suggestQuerySchema,
  updateRailAlertSchema,
} from '@apex/shared';
import type { ControllerDeps } from '../controllers/context';
import { platformController } from '../controllers/platformController';
import { railController } from '../controllers/railController';
import { validate } from '../middleware/validate';
import { catalogRoutes } from './catalog.routes';
import { incidentRoutes } from './incidents.routes';
import { workOrderRoutes } from './workOrders.routes';

/** Mounts every API endpoint. Each resource has its own router file. */
export function apiRoutes(deps: ControllerDeps) {
  const r = Router();
  const p = platformController(deps);
  const rail = railController(deps);
  const catalog = catalogRoutes(deps);

  // Platform
  r.get('/health', p.health);
  r.get('/me', p.me);
  r.get('/reference', p.reference);
  r.get('/dashboard', p.dashboard);
  r.get('/search', validate({ query: searchQuerySchema }), p.search);
  r.get('/activity', validate({ query: activityQuerySchema }), p.activity);
  r.get('/locks', p.locks);
  r.get('/units/:id/timeline', validate({ params: idParamSchema }), p.timeline);

  // Apps
  r.use('/work-orders', workOrderRoutes(deps));
  r.use('/incidents', incidentRoutes(deps));
  r.use('/parts', catalog.parts);
  r.use('/units', catalog.units);
  r.use('/customers', catalog.customers);

  r.get('/rail/board', rail.board);
  r.patch('/rail/alerts/:id', validate({ params: idParamSchema, body: updateRailAlertSchema }), rail.updateAlert);
  r.post('/rail/alerts/:id/work-order', validate({ params: idParamSchema, body: railAlertToWorkOrderSchema }), rail.createWorkOrder);
  r.post('/rail/alerts/:id/incident', validate({ params: idParamSchema, body: railAlertToIncidentSchema }), rail.createIncident);

  // Apex AI (simulated)
  r.get('/ai/briefing', p.briefing);
  r.get('/ai/suggest-job', validate({ query: suggestQuerySchema }), p.suggestJob);
  r.get('/ai/suggest-job/rail/:id', validate({ params: idParamSchema }), p.suggestJobForRailAlert);
  return r;
}
