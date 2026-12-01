import type { Repository } from '../repositories';
import { ActivityService } from './activityService';
import { AiService } from './aiService';
import { CatalogService } from './catalogService';
import { DashboardService } from './dashboardService';
import { IncidentService } from './incidentService';
import { PlatformService } from './platformService';
import { RailService } from './railService';
import { WorkOrderService } from './workOrderService';

/** Composition root: wires every service to one repository. */
export function createServices(repo: Repository) {
  const activity = new ActivityService(repo);
  const workOrders = new WorkOrderService(repo, activity);
  const incidents = new IncidentService(repo, activity, workOrders);
  return {
    repo,
    activity,
    workOrders,
    incidents,
    rail: new RailService(repo, activity, workOrders, incidents),
    catalog: new CatalogService(repo),
    dashboard: new DashboardService(repo),
    ai: new AiService(repo),
    platform: new PlatformService(repo),
  };
}

export type Services = ReturnType<typeof createServices>;
