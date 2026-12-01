import {
  canDeleteWorkOrder,
  canTransitionWorkOrder,
  createWorkOrderSchema,
  isWorkOrderEditable,
  partItemInputSchema,
  SHOP_LABOR_RATE,
  updatePartItemSchema,
  updateWorkOrderSchema,
  WORK_ORDER_STATUS_LABEL,
  type Actor,
  type CreateWorkOrderInput,
  type ListQuery,
  type PartItemInput,
  type Priority,
  type UpdatePartItemInput,
  type UpdateWorkOrderInput,
  type WorkOrder,
  type WorkOrderPart,
  type WorkOrderSource,
} from '@apex/shared';
import { ConflictError, NotFoundError, ValidationError } from '../lib/errors';
import type { NewPartItem, Repository, WorkOrderPatch } from '../repositories';
import type { ActivityService } from './activityService';
import { assertCan } from './permissions';

export interface HandOffParams {
  unitId: string;
  source: Exclude<WorkOrderSource, 'walk_in'>;
  incidentId: string | null;
  railAlertId: string | null;
  complaint: string;
  priority: Priority;
  expectedAt: string | null;
  technician: string | null;
  bay: string | null;
  laborHours: number;
  parts: PartItemInput[];
}

/**
 * Apex Shop work orders. Two independently-editable parts:
 *  - details (complaint, status, labour hours/rate, tech, bay) -> work_orders
 *  - part items                                                -> work_order_parts
 * Stock is consumed when a part item is added and returned when it is removed.
 */
export class WorkOrderService {
  constructor(
    private readonly repo: Repository,
    private readonly activity: ActivityService,
  ) {}

  page(q: ListQuery) {
    return this.repo.pageWorkOrders(q);
  }

  list() {
    return this.repo.listWorkOrders();
  }

  async get(id: string): Promise<WorkOrder> {
    const wo = await this.repo.getWorkOrder(id);
    if (!wo) throw new NotFoundError('Work order');
    return wo;
  }

  /* ---------- Part item helpers ---------- */

  /** Normalise an item: catalogue parts get their part number from the catalogue. */
  private async prepareItem(input: PartItemInput, actor: Actor): Promise<NewPartItem> {
    const item = partItemInputSchema.parse(input);
    if (!item.partId) return { ...item, partId: null, partNumber: null, addedBy: actor.name };
    const part = await this.repo.getPart(item.partId);
    if (!part) throw new ValidationError('Unknown part — pick one from the catalogue');
    return { ...item, partId: part.id, partNumber: part.partNumber, addedBy: actor.name };
  }

  private async moveStock(item: Pick<WorkOrderPart, 'partId'>, consumed: number) {
    if (item.partId && consumed !== 0) await this.repo.adjustPartStock(item.partId, -consumed);
  }

  /* ---------- Create ---------- */

  private async insert(
    actor: Actor,
    base: Omit<WorkOrder, 'id' | 'number' | 'createdAt' | 'updatedAt' | 'parts' | 'customerId' | 'createdBy' | 'laborRate'> & {
      laborRate?: number;
    },
    rawParts: PartItemInput[],
  ): Promise<WorkOrder> {
    const unit = await this.repo.getUnit(base.unitId);
    if (!unit) throw new ValidationError('Unknown unit');
    const parts = await Promise.all(rawParts.map((p) => this.prepareItem(p, actor)));
    const wo = await this.repo.createWorkOrder({
      ...base,
      laborRate: base.laborRate ?? SHOP_LABOR_RATE,
      customerId: unit.customerId,
      createdBy: actor.name,
      parts,
    });
    for (const p of wo.parts) await this.moveStock(p, p.quantity);
    return wo;
  }

  async create(input: CreateWorkOrderInput, actor: Actor): Promise<WorkOrder> {
    assertCan(actor, 'workorder:create');
    const data = createWorkOrderSchema.parse(input);
    const wo = await this.insert(
      actor,
      {
        unitId: data.unitId,
        source: 'walk_in',
        incidentId: null,
        railAlertId: null,
        complaint: data.complaint,
        priority: data.priority,
        status: 'open',
        technician: data.technician,
        bay: data.bay,
        laborHours: data.laborHours,
        laborRate: data.laborRate,
        expectedAt: null,
        checkedInAt: new Date().toISOString(),
      },
      data.parts,
    );
    await this.log(wo, `${wo.number} opened (walk-in)`, actor);
    return wo;
  }

  /** Created from another app (OTR incident / Rail alert). Caller checks permissions. */
  createFromHandOff(params: HandOffParams, actor: Actor): Promise<WorkOrder> {
    const { parts, ...rest } = params;
    return this.insert(actor, { ...rest, status: 'open', checkedInAt: null }, parts);
  }

  /* ---------- Details ---------- */

  async update(id: string, input: UpdateWorkOrderInput, actor: Actor): Promise<WorkOrder> {
    assertCan(actor, 'workorder:update');
    const data = updateWorkOrderSchema.parse(input);
    const wo = await this.get(id);
    if (!isWorkOrderEditable(wo.status)) throw new ConflictError(`${wo.number} is invoiced and locked`);

    const patch: WorkOrderPatch = {};
    const messages: string[] = [];
    if (data.complaint !== undefined) patch.complaint = data.complaint;
    if (data.priority !== undefined) patch.priority = data.priority;
    if (data.bay !== undefined) patch.bay = data.bay;
    if (data.laborHours !== undefined) patch.laborHours = data.laborHours;
    if (data.laborRate !== undefined) {
      if (data.laborRate !== wo.laborRate) assertCan(actor, 'workorder:view_costing');
      patch.laborRate = data.laborRate;
    }
    if (data.technician !== undefined) {
      patch.technician = data.technician;
      if (data.technician && data.technician !== wo.technician) messages.push(`${wo.number} assigned to ${data.technician}`);
    }
    if (data.checkIn) {
      if (wo.checkedInAt) throw new ConflictError(`${wo.number} is already checked in`);
      patch.checkedInAt = new Date().toISOString();
      messages.push(`Unit checked in for ${wo.number}`);
    }

    if (data.status && data.status !== wo.status) {
      const to = data.status;
      if (!canTransitionWorkOrder(wo.status, to)) {
        throw new ConflictError(
          `Cannot move ${wo.number} from ${WORK_ORDER_STATUS_LABEL[wo.status]} to ${WORK_ORDER_STATUS_LABEL[to]}`,
        );
      }
      const technician = patch.technician !== undefined ? patch.technician : wo.technician;
      if (to === 'in_progress' && !technician) throw new ConflictError('Assign a technician before starting work');
      const hours = patch.laborHours ?? wo.laborHours;
      if (to === 'completed' && hours <= 0 && wo.parts.length === 0) {
        throw new ConflictError('Record labour hours or part items before completing');
      }
      if (to === 'invoiced') assertCan(actor, 'workorder:invoice');
      if (to === 'in_progress' && !wo.checkedInAt && !patch.checkedInAt) patch.checkedInAt = new Date().toISOString();
      patch.status = to;
      messages.push(`${wo.number}: ${WORK_ORDER_STATUS_LABEL[wo.status]} → ${WORK_ORDER_STATUS_LABEL[to]}`);
    }

    const updated = await this.repo.updateWorkOrder(id, patch);
    for (const m of messages) await this.log(wo, m, actor);
    return updated;
  }

  async remove(id: string, actor: Actor): Promise<WorkOrder> {
    assertCan(actor, 'workorder:delete');
    const wo = await this.get(id);
    if (!canDeleteWorkOrder(wo.status)) throw new ConflictError(`${wo.number} is invoiced and cannot be deleted`);
    await this.repo.deleteWorkOrder(id);
    for (const p of wo.parts) await this.moveStock(p, -p.quantity); // return stock
    if (wo.incidentId) {
      // The roadside call goes back to the OTR queue rather than being orphaned.
      const inc = await this.repo.getIncident(wo.incidentId);
      if (inc?.status === 'sent_to_shop') await this.repo.updateIncident(inc.id, { status: 'on_site', workOrderId: null });
    }
    await this.log(wo, `${wo.number} deleted`, actor);
    return wo;
  }

  /* ---------- Part items ---------- */

  private async editable(workOrderId: string, actor: Actor): Promise<WorkOrder> {
    assertCan(actor, 'workorder:update');
    const wo = await this.get(workOrderId);
    if (!isWorkOrderEditable(wo.status)) throw new ConflictError(`${wo.number} is invoiced and locked`);
    return wo;
  }

  async addPartItem(workOrderId: string, input: PartItemInput, actor: Actor): Promise<WorkOrderPart> {
    const wo = await this.editable(workOrderId, actor);
    const item = await this.repo.addPartItem(workOrderId, await this.prepareItem(input, actor));
    await this.moveStock(item, item.quantity);
    await this.log(wo, `${item.partNumber ?? item.description} ×${item.quantity} added to ${wo.number}`, actor);
    return item;
  }

  async updatePartItem(workOrderId: string, itemId: string, input: UpdatePartItemInput, actor: Actor) {
    await this.editable(workOrderId, actor);
    const data = updatePartItemSchema.parse(input);
    const existing = await this.repo.getPartItem(itemId);
    if (!existing || existing.workOrderId !== workOrderId) throw new NotFoundError('Part item');
    // Pricing is restricted (technicians can change quantities, not prices).
    if (data.unitPrice !== undefined && data.unitPrice !== existing.unitPrice) assertCan(actor, 'workorder:view_costing');
    const merged = await this.prepareItem(
      {
        partId: data.partId !== undefined ? data.partId : existing.partId,
        description: data.description ?? existing.description,
        quantity: data.quantity ?? existing.quantity,
        unitPrice: data.unitPrice ?? existing.unitPrice,
      },
      actor,
    );
    const { addedBy: _keepOriginalAuthor, ...patch } = merged;
    // Return the old quantity, consume the new one (also handles part swaps).
    await this.moveStock(existing, -existing.quantity);
    const updated = await this.repo.updatePartItem(itemId, patch);
    await this.moveStock(updated, updated.quantity);
    return updated;
  }

  async removePartItem(workOrderId: string, itemId: string, actor: Actor): Promise<WorkOrderPart> {
    const wo = await this.editable(workOrderId, actor);
    const existing = await this.repo.getPartItem(itemId);
    if (!existing || existing.workOrderId !== workOrderId) throw new NotFoundError('Part item');
    await this.repo.deletePartItem(itemId);
    await this.moveStock(existing, -existing.quantity);
    await this.log(wo, `${existing.partNumber ?? existing.description} removed from ${wo.number}`, actor);
    return existing;
  }

  private log(wo: WorkOrder, message: string, actor: Actor) {
    return this.activity.log({
      app: 'shop',
      entityType: 'work_order',
      entityId: wo.id,
      unitId: wo.unitId,
      message,
      actor: actor.name,
    });
  }
}
