import {
  RAIL_ALERT_LABEL,
  railAlertToIncidentSchema,
  railAlertToWorkOrderSchema,
  updateRailAlertSchema,
  type Actor,
  type Incident,
  type RailAlert,
  type RailAlertToIncidentInput,
  type RailAlertToWorkOrderInput,
  type RailUnitStatus,
  type UpdateRailAlertInput,
  type WorkOrder,
} from '@apex/shared';
import { ConflictError, NotFoundError } from '../lib/errors';
import type { Repository } from '../repositories';
import type { ActivityService } from './activityService';
import type { IncidentService } from './incidentService';
import { assertCan } from './permissions';
import type { WorkOrderService } from './workOrderService';

/**
 * Apex Rail. Telemetry is SIMULATED: readings come from the seed data
 * (in production they would be ingested from the reefer OEM telematics APIs).
 */
export class RailService {
  constructor(
    private readonly repo: Repository,
    private readonly activity: ActivityService,
    private readonly workOrders: WorkOrderService,
    private readonly incidents: IncidentService,
  ) {}

  async board(): Promise<RailUnitStatus[]> {
    const [units, readings, alerts] = await Promise.all([
      this.repo.listUnits(),
      this.repo.listRailReadings(24),
      this.repo.listRailAlerts(),
    ]);
    return units
      .filter((u) => u.type === 'rail_reefer')
      .map((unit) => {
        const history = readings
          .filter((r) => r.unitId === unit.id)
          .sort((a, b) => a.at.localeCompare(b.at));
        return {
          unit,
          latest: history.at(-1) ?? null,
          history,
          openAlerts: alerts
            .filter((a) => a.unitId === unit.id && a.status !== 'resolved')
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        };
      });
  }

  listAlerts() {
    return this.repo.listRailAlerts();
  }

  private async getAlert(id: string): Promise<RailAlert> {
    const alert = await this.repo.getRailAlert(id);
    if (!alert) throw new NotFoundError('Rail alert');
    return alert;
  }

  async updateAlert(id: string, input: UpdateRailAlertInput, actor: Actor): Promise<RailAlert> {
    assertCan(actor, 'rail:manage');
    const { status } = updateRailAlertSchema.parse(input);
    const alert = await this.getAlert(id);
    if (alert.status === 'resolved') throw new ConflictError('Alert is already resolved');
    if (alert.status === status) return alert;

    const updated = await this.repo.updateRailAlert(id, {
      status,
      acknowledgedBy: alert.acknowledgedBy ?? actor.name,
    });
    const unit = await this.repo.getUnit(alert.unitId);
    await this.activity.log({
      app: 'rail',
      entityType: 'rail_alert',
      entityId: id,
      unitId: alert.unitId,
      message: `${RAIL_ALERT_LABEL[alert.type]} on ${unit?.unitNumber ?? 'unit'} ${status}`,
      actor: actor.name,
    });
    return updated;
  }

  /** Rail -> Shop hand-off: schedule a repair for when the railcar reaches the shop. */
  async createWorkOrder(
    id: string,
    input: RailAlertToWorkOrderInput,
    actor: Actor,
  ): Promise<{ alert: RailAlert; workOrder: WorkOrder }> {
    assertCan(actor, 'rail:manage');
    assertCan(actor, 'workorder:create');
    const data = railAlertToWorkOrderSchema.parse(input);
    const alert = await this.getAlert(id);
    if (alert.workOrderId) throw new ConflictError('This alert already has a work order');

    const workOrder = await this.workOrders.createFromHandOff(
      {
        unitId: alert.unitId,
        source: 'rail',
        incidentId: null,
        railAlertId: alert.id,
        complaint: data.complaint,
        priority: alert.severity,
        expectedAt: data.expectedAt,
        technician: null,
        bay: null,
        laborHours: data.laborHours,
        parts: data.parts,
      },
      actor,
    );
    const updated = await this.repo.updateRailAlert(id, {
      workOrderId: workOrder.id,
      status: alert.status === 'open' ? 'acknowledged' : alert.status,
      acknowledgedBy: alert.acknowledgedBy ?? actor.name,
    });
    await this.activity.log({
      app: 'rail',
      entityType: 'rail_alert',
      entityId: id,
      unitId: alert.unitId,
      message: `${RAIL_ALERT_LABEL[alert.type]} sent to shop as ${workOrder.number}`,
      actor: actor.name,
    });
    await this.activity.log({
      app: 'shop',
      entityType: 'work_order',
      entityId: workOrder.id,
      unitId: alert.unitId,
      message: `${workOrder.number} created from rail alert — unit incoming`,
      actor: actor.name,
    });
    return { alert: updated, workOrder };
  }

  /**
   * Rail -> OTR hand-off: dispatch roadside help to a railcar (e.g. refuel a
   * reefer in transit before it runs dry). Creates a linked OTR incident and
   * acknowledges the alert, so the unit timeline reads alert -> incident -> work order.
   */
  async createIncident(
    id: string,
    input: RailAlertToIncidentInput,
    actor: Actor,
  ): Promise<{ alert: RailAlert; incident: Incident }> {
    assertCan(actor, 'rail:manage');
    assertCan(actor, 'incident:create');
    const data = railAlertToIncidentSchema.parse(input);
    const alert = await this.getAlert(id);
    if (alert.incidentId) throw new ConflictError('This alert already has an OTR incident');
    if (alert.status === 'resolved') throw new ConflictError('This alert is resolved');

    const { incident } = await this.incidents.insert(
      { ...data, unitId: alert.unitId },
      { source: 'rail_alert', railAlertId: alert.id },
      actor,
    );
    const updated = await this.repo.updateRailAlert(id, {
      incidentId: incident.id,
      status: alert.status === 'open' ? 'acknowledged' : alert.status,
      acknowledgedBy: alert.acknowledgedBy ?? actor.name,
    });
    await this.activity.log({
      app: 'rail',
      entityType: 'rail_alert',
      entityId: id,
      unitId: alert.unitId,
      message: `${RAIL_ALERT_LABEL[alert.type]} dispatched to OTR as ${incident.number}`,
      actor: actor.name,
    });
    return { alert: updated, incident };
  }
}
