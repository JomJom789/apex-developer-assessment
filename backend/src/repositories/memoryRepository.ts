import { randomUUID } from 'node:crypto';
import type {
  ActivityItem,
  Customer,
  Incident,
  IncidentEvent,
  ListQuery,
  Part,
  RailAlert,
  Unit,
  WorkOrder,
  WorkOrderPart,
} from '@apex/shared';
import { buildSeed, type SeedData } from '../data/seed';
import { ConflictError, NotFoundError } from '../lib/errors';
import { LIST_CONFIG, paginateInMemory } from './listConfig';
import type {
  ActivityFilter,
  IncidentPatch,
  NewCustomer,
  NewIncident,
  NewPart,
  NewPartItem,
  NewUnit,
  NewWorkOrder,
  PartItemPatch,
  RailAlertPatch,
  Repository,
  WorkOrderPatch,
} from './types';

/**
 * In-memory repository. Used when Supabase is not configured (local demo,
 * reviewers running without credentials) and in automated tests.
 * Mirrors the database's constraints (unique numbers, FK "in use" checks)
 * so behaviour is identical. Data resets when the server restarts.
 */
export class MemoryRepository implements Repository {
  readonly kind = 'memory' as const;
  private db: SeedData;

  constructor(seed: SeedData = buildSeed()) {
    this.db = structuredClone(seed);
  }

  private now() {
    return new Date().toISOString();
  }
  private clone<T>(v: T): T {
    return structuredClone(v);
  }
  private find<T extends { id: string }>(rows: T[], id: string, entity: string): T {
    const row = rows.find((r) => r.id === id);
    if (!row) throw new NotFoundError(entity);
    return row;
  }
  private remove<T extends { id: string }>(rows: T[], id: string, entity: string) {
    const i = rows.findIndex((r) => r.id === id);
    if (i === -1) throw new NotFoundError(entity);
    rows.splice(i, 1);
  }

  /* ---------- Customers ---------- */

  async listCustomers() {
    return this.clone(this.db.customers);
  }
  async pageCustomers(q: ListQuery) {
    return this.clone(paginateInMemory(this.db.customers, q, LIST_CONFIG.customers));
  }
  async getCustomer(id: string) {
    return this.clone(this.db.customers.find((c) => c.id === id) ?? null);
  }
  async createCustomer(data: NewCustomer): Promise<Customer> {
    const c = { ...data, id: randomUUID() };
    this.db.customers.push(c);
    return this.clone(c);
  }
  async updateCustomer(id: string, patch: Partial<NewCustomer>) {
    return this.clone(Object.assign(this.find(this.db.customers, id, 'Customer'), patch));
  }
  async deleteCustomer(id: string) {
    if (this.db.units.some((u) => u.customerId === id)) {
      throw new ConflictError('This customer still has units. Reassign or delete them first.');
    }
    this.remove(this.db.customers, id, 'Customer');
  }

  /* ---------- Units ---------- */

  async listUnits() {
    return this.clone(this.db.units);
  }
  async pageUnits(q: ListQuery) {
    return this.clone(paginateInMemory(this.db.units, q, LIST_CONFIG.units));
  }
  async getUnit(id: string) {
    return this.clone(this.db.units.find((u) => u.id === id) ?? null);
  }
  private assertUniqueUnit(unitNumber: string, exceptId?: string) {
    if (this.db.units.some((u) => u.unitNumber === unitNumber && u.id !== exceptId)) {
      throw new ConflictError(`Unit ${unitNumber} already exists`);
    }
  }
  async createUnit(data: NewUnit): Promise<Unit> {
    this.assertUniqueUnit(data.unitNumber);
    const u = { ...data, id: randomUUID() };
    this.db.units.push(u);
    return this.clone(u);
  }
  async updateUnit(id: string, patch: Partial<NewUnit>) {
    if (patch.unitNumber) this.assertUniqueUnit(patch.unitNumber, id);
    return this.clone(Object.assign(this.find(this.db.units, id, 'Unit'), patch));
  }
  async deleteUnit(id: string) {
    const used =
      this.db.workOrders.some((w) => w.unitId === id) ||
      this.db.incidents.some((i) => i.unitId === id) ||
      this.db.railAlerts.some((a) => a.unitId === id);
    if (used) throw new ConflictError('This unit has service history and cannot be deleted.');
    this.remove(this.db.units, id, 'Unit');
  }

  /* ---------- Parts catalogue ---------- */

  async listParts() {
    return this.clone(this.db.parts);
  }
  async pageParts(q: ListQuery) {
    return this.clone(paginateInMemory(this.db.parts, q, LIST_CONFIG.parts));
  }
  async getPart(id: string) {
    return this.clone(this.db.parts.find((p) => p.id === id) ?? null);
  }
  private assertUniquePart(partNumber: string, exceptId?: string) {
    if (this.db.parts.some((p) => p.partNumber === partNumber && p.id !== exceptId)) {
      throw new ConflictError(`Part ${partNumber} already exists`);
    }
  }
  async createPart(data: NewPart): Promise<Part> {
    this.assertUniquePart(data.partNumber);
    const p = { ...data, id: randomUUID() };
    this.db.parts.push(p);
    return this.clone(p);
  }
  async updatePart(id: string, patch: Partial<NewPart>) {
    if (patch.partNumber) this.assertUniquePart(patch.partNumber, id);
    return this.clone(Object.assign(this.find(this.db.parts, id, 'Part'), patch));
  }
  async deletePart(id: string) {
    if (this.db.workOrders.some((w) => w.parts.some((p) => p.partId === id))) {
      throw new ConflictError('This part is used on work orders and cannot be deleted.');
    }
    this.remove(this.db.parts, id, 'Part');
  }
  async adjustPartStock(id: string, delta: number) {
    this.find(this.db.parts, id, 'Part').onHand += delta;
  }

  async listProviders() {
    return this.clone(this.db.providers);
  }

  /* ---------- OTR ---------- */

  async listIncidents() {
    return this.clone(this.db.incidents);
  }
  async pageIncidents(q: ListQuery) {
    return this.clone(paginateInMemory(this.db.incidents, q, LIST_CONFIG.incidents));
  }
  async getIncident(id: string) {
    return this.clone(this.db.incidents.find((i) => i.id === id) ?? null);
  }
  async createIncident(data: NewIncident): Promise<Incident> {
    const ts = this.now();
    const incident: Incident = {
      ...data,
      id: randomUUID(),
      number: `OTR-${this.db.counters.incident++}`,
      createdAt: ts,
      updatedAt: ts,
    };
    this.db.incidents.push(incident);
    return this.clone(incident);
  }
  async updateIncident(id: string, patch: IncidentPatch) {
    return this.clone(Object.assign(this.find(this.db.incidents, id, 'Incident'), patch, { updatedAt: this.now() }));
  }
  async deleteIncident(id: string) {
    this.remove(this.db.incidents, id, 'Incident');
    this.db.incidentEvents = this.db.incidentEvents.filter((e) => e.incidentId !== id);
    for (const a of this.db.railAlerts) if (a.incidentId === id) a.incidentId = null;
  }
  async listIncidentEvents(incidentId: string) {
    return this.clone(
      this.db.incidentEvents.filter((e) => e.incidentId === incidentId).sort((a, b) => a.at.localeCompare(b.at)),
    );
  }
  async addIncidentEvent(event: Omit<IncidentEvent, 'id' | 'at'>): Promise<IncidentEvent> {
    const e: IncidentEvent = { ...event, id: randomUUID(), at: this.now() };
    this.db.incidentEvents.push(e);
    return this.clone(e);
  }

  /* ---------- Shop: work orders ---------- */

  async listWorkOrders() {
    return this.clone(this.db.workOrders);
  }
  async pageWorkOrders(q: ListQuery) {
    return this.clone(paginateInMemory(this.db.workOrders, q, LIST_CONFIG.work_orders));
  }
  async getWorkOrder(id: string) {
    return this.clone(this.db.workOrders.find((w) => w.id === id) ?? null);
  }
  async createWorkOrder(data: NewWorkOrder): Promise<WorkOrder> {
    const ts = this.now();
    const woId = randomUUID();
    const wo: WorkOrder = {
      ...data,
      id: woId,
      number: `WO-${this.db.counters.work_order++}`,
      parts: data.parts.map((p) => ({ ...p, id: randomUUID(), workOrderId: woId, createdAt: ts })),
      createdAt: ts,
      updatedAt: ts,
    };
    this.db.workOrders.push(wo);
    return this.clone(wo);
  }
  async updateWorkOrder(id: string, patch: WorkOrderPatch) {
    return this.clone(Object.assign(this.find(this.db.workOrders, id, 'Work order'), patch, { updatedAt: this.now() }));
  }
  async deleteWorkOrder(id: string) {
    this.remove(this.db.workOrders, id, 'Work order');
    // Mirror ON DELETE SET NULL on referencing rows.
    for (const i of this.db.incidents) if (i.workOrderId === id) i.workOrderId = null;
    for (const a of this.db.railAlerts) if (a.workOrderId === id) a.workOrderId = null;
  }

  /* ---------- Shop: part items ---------- */

  private locateItem(itemId: string): { wo: WorkOrder; item: WorkOrderPart } | null {
    for (const wo of this.db.workOrders) {
      const item = wo.parts.find((p) => p.id === itemId);
      if (item) return { wo, item };
    }
    return null;
  }
  async getPartItem(itemId: string) {
    return this.clone(this.locateItem(itemId)?.item ?? null);
  }
  async addPartItem(workOrderId: string, item: NewPartItem): Promise<WorkOrderPart> {
    const wo = this.find(this.db.workOrders, workOrderId, 'Work order');
    const created: WorkOrderPart = { ...item, id: randomUUID(), workOrderId, createdAt: this.now() };
    wo.parts.push(created);
    return this.clone(created);
  }
  async updatePartItem(itemId: string, patch: PartItemPatch) {
    const found = this.locateItem(itemId);
    if (!found) throw new NotFoundError('Part item');
    return this.clone(Object.assign(found.item, patch));
  }
  async deletePartItem(itemId: string) {
    const found = this.locateItem(itemId);
    if (!found) throw new NotFoundError('Part item');
    found.wo.parts = found.wo.parts.filter((p) => p.id !== itemId);
  }

  /* ---------- Rail ---------- */

  async listRailAlerts() {
    return this.clone(this.db.railAlerts);
  }
  async getRailAlert(id: string) {
    return this.clone(this.db.railAlerts.find((a) => a.id === id) ?? null);
  }
  async updateRailAlert(id: string, patch: RailAlertPatch): Promise<RailAlert> {
    return this.clone(Object.assign(this.find(this.db.railAlerts, id, 'Rail alert'), patch, { updatedAt: this.now() }));
  }
  async listRailReadings(sinceHours: number) {
    const since = Date.now() - sinceHours * 3_600_000;
    return this.clone(this.db.railReadings.filter((r) => Date.parse(r.at) >= since));
  }

  /* ---------- Activity ---------- */

  async listActivity(filter: ActivityFilter = {}) {
    let items = [...this.db.activity];
    if (filter.unitId) items = items.filter((a) => a.unitId === filter.unitId);
    items.sort((a, b) => b.at.localeCompare(a.at));
    return this.clone(items.slice(0, filter.limit ?? 50));
  }
  async addActivity(item: Omit<ActivityItem, 'id' | 'at'>): Promise<ActivityItem> {
    const a: ActivityItem = { ...item, id: randomUUID(), at: this.now() };
    this.db.activity.push(a);
    return this.clone(a);
  }
}
