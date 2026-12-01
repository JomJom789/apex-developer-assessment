import {
  canConvertIncident,
  canTransitionIncident,
  convertIncidentSchema,
  createIncidentSchema,
  INCIDENT_STATUS_LABEL,
  ISSUE_TYPE_LABEL,
  PRIORITY_LABEL,
  updateIncidentSchema,
  type Actor,
  type ConvertIncidentInput,
  type CreateIncidentInput,
  type Incident,
  type IncidentEvent,
  type ListQuery,
  type UpdateIncidentInput,
  type WorkOrder,
} from '@apex/shared';
import { ConflictError, NotFoundError, ValidationError } from '../lib/errors';
import type { IncidentPatch, Repository } from '../repositories';
import type { ActivityService } from './activityService';
import { assertCan } from './permissions';
import type { WorkOrderService } from './workOrderService';

export interface IncidentDetail {
  incident: Incident;
  events: IncidentEvent[];
}

export class IncidentService {
  constructor(
    private readonly repo: Repository,
    private readonly activity: ActivityService,
    private readonly workOrders: WorkOrderService,
  ) {}

  page(q: ListQuery) {
    return this.repo.pageIncidents(q);
  }

  private async getIncident(id: string): Promise<Incident> {
    const incident = await this.repo.getIncident(id);
    if (!incident) throw new NotFoundError('Incident');
    return incident;
  }

  async get(id: string): Promise<IncidentDetail> {
    const incident = await this.getIncident(id);
    const events = await this.repo.listIncidentEvents(id);
    return { incident, events };
  }

  async create(input: CreateIncidentInput, actor: Actor): Promise<IncidentDetail> {
    assertCan(actor, 'incident:create');
    const data = createIncidentSchema.parse(input);
    return this.insert(data, { source: 'phone', railAlertId: null }, actor);
  }

  /**
   * Shared by phone-in calls and Rail -> OTR hand-offs. Permission and input
   * validation are done by the caller.
   */
  async insert(
    data: Omit<CreateIncidentInput, 'priority' | 'issueType'> & Pick<Incident, 'priority' | 'issueType'>,
    origin: { source: Incident['source']; railAlertId: string | null },
    actor: Actor,
  ): Promise<IncidentDetail> {
    const unit = await this.repo.getUnit(data.unitId);
    if (!unit) throw new ValidationError('Unknown unit');

    const incident = await this.repo.createIncident({
      ...data,
      customerId: unit.customerId,
      status: 'new',
      source: origin.source,
      providerId: null,
      etaAt: null,
      workOrderId: null,
      railAlertId: origin.railAlertId,
      createdBy: actor.name,
    });
    const via = origin.source === 'rail_alert' ? ' from a rail telemetry alert' : '';
    await this.repo.addIncidentEvent({
      incidentId: incident.id,
      type: 'created',
      message: `Incident logged${via} — ${ISSUE_TYPE_LABEL[incident.issueType]}, ${PRIORITY_LABEL[incident.priority]} priority`,
      actor: actor.name,
    });
    await this.activity.log({
      app: 'otr',
      entityType: 'incident',
      entityId: incident.id,
      unitId: incident.unitId,
      message: `${incident.number} logged for ${unit.unitNumber}${via} — ${ISSUE_TYPE_LABEL[incident.issueType]}`,
      actor: actor.name,
    });
    return this.get(incident.id);
  }

  async update(id: string, input: UpdateIncidentInput, actor: Actor): Promise<IncidentDetail> {
    assertCan(actor, 'incident:update');
    const data = updateIncidentSchema.parse(input);
    const incident = await this.getIncident(id);
    const patch: IncidentPatch = {};
    const events: { type: IncidentEvent['type']; message: string }[] = [];

    const isClosed = !['new', 'dispatched', 'en_route', 'on_site'].includes(incident.status);
    const { note, status, providerId, etaAt, priority, ...fields } = data;
    const editsFields = Object.values(fields).some((v) => v !== undefined);
    if (isClosed && (providerId !== undefined || etaAt !== undefined || status || editsFields)) {
      throw new ConflictError(`${incident.number} is ${INCIDENT_STATUS_LABEL[incident.status].toLowerCase()} and can't be changed`);
    }

    // Plain field edits (driver, location, issue, description).
    const changed = (Object.keys(fields) as (keyof typeof fields)[]).filter(
      (k) => fields[k] !== undefined && fields[k] !== incident[k],
    );
    if (changed.length) {
      Object.assign(patch, Object.fromEntries(changed.map((k) => [k, fields[k]])));
      events.push({ type: 'note', message: `Details edited (${changed.join(', ')})` });
    }

    if (providerId !== undefined && providerId !== incident.providerId) {
      if (providerId) {
        const providers = await this.repo.listProviders();
        const provider = providers.find((p) => p.id === providerId);
        if (!provider) throw new ValidationError('Unknown service provider');
        events.push({ type: 'provider_assigned', message: `${provider.name} assigned` });
      } else {
        events.push({ type: 'provider_assigned', message: 'Service provider unassigned' });
      }
      patch.providerId = providerId;
    }

    if (etaAt !== undefined && etaAt !== incident.etaAt) {
      patch.etaAt = etaAt;
      if (etaAt) {
        const time = new Date(etaAt).toLocaleTimeString('en-CA', { hour: '2-digit', minute: '2-digit' });
        events.push({ type: 'note', message: `ETA set to ${time}` });
      }
    }

    if (priority && priority !== incident.priority) {
      patch.priority = priority;
      events.push({
        type: 'note',
        message: `Priority ${PRIORITY_LABEL[incident.priority]} → ${PRIORITY_LABEL[priority]}`,
      });
    }

    if (status && status !== incident.status) {
      if (status === 'sent_to_shop') {
        throw new ConflictError('Use "Convert to work order" to send a unit to the shop');
      }
      if (!canTransitionIncident(incident.status, status)) {
        throw new ConflictError(
          `Cannot move ${incident.number} from ${INCIDENT_STATUS_LABEL[incident.status]} to ${INCIDENT_STATUS_LABEL[status]}`,
        );
      }
      const providerId = patch.providerId !== undefined ? patch.providerId : incident.providerId;
      if (status === 'dispatched' && !providerId) {
        throw new ConflictError('Assign a service provider before dispatching');
      }
      patch.status = status;
      events.push({
        type: 'status_change',
        message: `Status: ${INCIDENT_STATUS_LABEL[incident.status]} → ${INCIDENT_STATUS_LABEL[status]}`,
      });
    }

    if (note) events.push({ type: 'note', message: note });

    if (Object.keys(patch).length) await this.repo.updateIncident(id, patch);
    for (const e of events) {
      await this.repo.addIncidentEvent({ incidentId: id, ...e, actor: actor.name });
    }
    if (patch.status) {
      await this.activity.log({
        app: 'otr',
        entityType: 'incident',
        entityId: id,
        unitId: incident.unitId,
        message: `${incident.number} ${INCIDENT_STATUS_LABEL[patch.status].toLowerCase()}`,
        actor: actor.name,
      });
    }
    return this.get(id);
  }

  async remove(id: string, actor: Actor): Promise<Incident> {
    assertCan(actor, 'incident:delete');
    const incident = await this.getIncident(id);
    if (incident.workOrderId) {
      throw new ConflictError(`${incident.number} is linked to a work order. Delete the work order first or cancel the call.`);
    }
    await this.repo.deleteIncident(id);
    await this.activity.log({
      app: 'otr',
      entityType: 'incident',
      entityId: id,
      unitId: incident.unitId,
      message: `${incident.number} deleted`,
      actor: actor.name,
    });
    return incident;
  }

  /**
   * Core cross-app workflow: hand an OTR incident to Apex Shop.
   * Creates a work order (pre-filled from the incident), links both records,
   * closes the incident as "sent to shop" and logs to both apps' activity.
   */
  async convertToWorkOrder(
    id: string,
    input: ConvertIncidentInput,
    actor: Actor,
  ): Promise<{ incident: Incident; workOrder: WorkOrder }> {
    assertCan(actor, 'incident:convert');
    const data = convertIncidentSchema.parse(input);
    const incident = await this.getIncident(id);
    if (incident.workOrderId) {
      throw new ConflictError(`${incident.number} is already linked to a work order`);
    }
    if (!canConvertIncident(incident.status)) {
      throw new ConflictError(
        `${incident.number} is ${INCIDENT_STATUS_LABEL[incident.status].toLowerCase()} and can't be sent to the shop`,
      );
    }

    const expectedAt =
      data.expectedAt ?? incident.etaAt ?? new Date(Date.now() + 2 * 3_600_000).toISOString();

    const workOrder = await this.workOrders.createFromHandOff(
      {
        unitId: incident.unitId,
        source: 'otr',
        incidentId: incident.id,
        railAlertId: null,
        complaint: data.complaint,
        priority: incident.priority,
        expectedAt,
        technician: data.technician,
        bay: data.bay,
        laborHours: data.laborHours,
        parts: data.parts,
      },
      actor,
    );

    const updated = await this.repo.updateIncident(id, {
      status: 'sent_to_shop',
      workOrderId: workOrder.id,
    });
    await this.repo.addIncidentEvent({
      incidentId: id,
      type: 'converted',
      message: `Converted to Shop work order ${workOrder.number}`,
      actor: actor.name,
    });
    await this.activity.log({
      app: 'otr',
      entityType: 'incident',
      entityId: id,
      unitId: incident.unitId,
      message: `${incident.number} sent to shop as ${workOrder.number}`,
      actor: actor.name,
    });
    await this.activity.log({
      app: 'shop',
      entityType: 'work_order',
      entityId: workOrder.id,
      unitId: workOrder.unitId,
      message: `${workOrder.number} created from ${incident.number} — unit incoming`,
      actor: actor.name,
    });
    return { incident: updated, workOrder };
  }
}
