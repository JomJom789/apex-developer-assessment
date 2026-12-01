import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import type {
  ActivityItem,
  Customer,
  Incident,
  IncidentEvent,
  ListQuery,
  Paginated,
  Part,
  RailAlert,
  RailReading,
  ServiceProvider,
  Unit,
  WorkOrder,
  WorkOrderPart,
} from '@apex/shared';
import { AppError, ConflictError, NotFoundError } from '../lib/errors';
import { toCamel, toSnake } from '../lib/case';
import { LIST_CONFIG, sanitizeSearch, type ListConfig } from './listConfig';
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

type Row = Record<string, unknown>;

/** Postgres `numeric` may arrive as a string; normalise to number. */
const num = (v: unknown) => (v === null || v === undefined ? v : Number(v));

/** Strip DB-only columns (e.g. generated priority_rank) from domain objects. */
const omitRank = (r: Row): Row => {
  const { priority_rank: _r, ...rest } = r;
  return rest;
};

const mapPart = (r: Row): Part => {
  const p = toCamel<Part>(r);
  return { ...p, unitPrice: num(p.unitPrice) as number };
};
const mapProvider = (r: Row): ServiceProvider => {
  const p = toCamel<ServiceProvider>(r);
  return { ...p, rating: num(p.rating) as number };
};
const mapPartItem = (r: Row): WorkOrderPart => {
  const l = toCamel<WorkOrderPart>(r);
  return { ...l, quantity: num(l.quantity) as number, unitPrice: num(l.unitPrice) as number };
};
const mapWorkOrder = (r: Row): WorkOrder => {
  const { parts, ...rest } = omitRank(r) as Row & { parts?: Row[] };
  const wo = toCamel<Omit<WorkOrder, 'parts'>>(rest);
  return {
    ...wo,
    laborHours: num(wo.laborHours) as number,
    laborRate: num(wo.laborRate) as number,
    parts: (parts ?? []).map(mapPartItem).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  };
};
const mapIncident = (r: Row): Incident => toCamel<Incident>(omitRank(r));
const mapReading = (r: Row): RailReading => {
  const { id: _id, ...rest } = r;
  const x = toCamel<RailReading>(rest);
  return {
    ...x,
    setpointC: num(x.setpointC) as number,
    returnAirC: num(x.returnAirC) as number,
    batteryV: num(x.batteryV) as number,
  };
};

const WORK_ORDER_SELECT = '*, parts:work_order_parts(*)';

/**
 * Supabase (Postgres) implementation. All queries go through the supabase-js
 * query builder, which sends values as parameters — no SQL is concatenated.
 * Requires the migration in backend/supabase/migrations and a service-role key.
 */
export class SupabaseRepository implements Repository {
  readonly kind = 'supabase' as const;

  constructor(private readonly sb: SupabaseClient) {}

  /** Translate Postgres errors into API errors. */
  private fail(error: PostgrestError, context: string): never {
    if (error.code === '23505') throw new ConflictError('A record with that number already exists');
    if (error.code === '23503') throw new ConflictError('This record is in use by other records and cannot be removed');
    if (error.code === '22P02') throw new NotFoundError('Record');
    throw new AppError(500, 'database_error', `${context} failed`, { code: error.code, message: error.message });
  }

  private async all<T>(table: string, map: (r: Row) => T, order: string, select = '*'): Promise<T[]> {
    const { data, error } = await this.sb.from(table).select(select).order(order);
    if (error) this.fail(error, `list ${table}`);
    return ((data ?? []) as unknown as Row[]).map(map);
  }

  private async page<T>(cfg: ListConfig, q: ListQuery, map: (r: Row) => T, select = '*'): Promise<Paginated<T>> {
    const run = async (page: number) => {
      const from = (page - 1) * q.pageSize;
      let query = this.sb.from(cfg.table).select(select, { count: 'exact' });
      for (const [key, col] of Object.entries(cfg.filters)) {
        const v = q.filters[key];
        if (v !== undefined) query = query.eq(col, v);
      }
      const term = q.search ? sanitizeSearch(q.search) : '';
      if (term) query = query.or(cfg.search.map((c) => `${c}.ilike.%${term}%`).join(','));
      const col = cfg.sort[q.sort] ?? Object.values(cfg.sort)[0];
      return query
        .order(col, { ascending: q.order === 'asc', nullsFirst: false })
        .order('id')
        .range(from, from + q.pageSize - 1);
    };

    let page = q.page;
    let res = await run(page);
    if (res.error?.code === 'PGRST103') {
      // Requested page is past the end (e.g. after deletes) -> fall back to page 1.
      page = 1;
      res = await run(page);
    }
    if (res.error) this.fail(res.error, `page ${cfg.table}`);
    const total = res.count ?? 0;
    return {
      items: ((res.data ?? []) as unknown as Row[]).map(map),
      total,
      page,
      pageSize: q.pageSize,
      pageCount: Math.max(1, Math.ceil(total / q.pageSize)),
    };
  }

  private async getById<T>(table: string, id: string, map: (r: Row) => T, select = '*'): Promise<T | null> {
    const { data, error } = await this.sb.from(table).select(select).eq('id', id).maybeSingle();
    if (error) {
      if (error.code === '22P02') return null; // malformed UUID
      this.fail(error, `get ${table}`);
    }
    return data ? map(data as unknown as Row) : null;
  }

  private async insert<T>(table: string, values: object, map: (r: Row) => T, select = '*'): Promise<T> {
    const { data, error } = await this.sb.from(table).insert(toSnake(values)).select(select).single();
    if (error) this.fail(error, `create ${table}`);
    return map(data as unknown as Row);
  }

  private async patch<T>(table: string, id: string, values: Row, map: (r: Row) => T, entity: string, select = '*') {
    const { data, error } = await this.sb.from(table).update(values).eq('id', id).select(select).maybeSingle();
    if (error) this.fail(error, `update ${table}`);
    if (!data) throw new NotFoundError(entity);
    return map(data as unknown as Row);
  }

  private async remove(table: string, id: string, entity: string) {
    const { data, error } = await this.sb.from(table).delete().eq('id', id).select('id');
    if (error) this.fail(error, `delete ${table}`);
    if (!data?.length) throw new NotFoundError(entity);
  }

  private stamp(patch: object): Row {
    return { ...toSnake(patch), updated_at: new Date().toISOString() };
  }

  /* ---------- Customers ---------- */

  listCustomers() {
    return this.all('customers', (r) => toCamel<Customer>(r), 'name');
  }
  pageCustomers(q: ListQuery) {
    return this.page(LIST_CONFIG.customers, q, (r) => toCamel<Customer>(r));
  }
  getCustomer(id: string) {
    return this.getById('customers', id, (r) => toCamel<Customer>(r));
  }
  createCustomer(data: NewCustomer) {
    return this.insert('customers', data, (r) => toCamel<Customer>(r));
  }
  updateCustomer(id: string, patch: Partial<NewCustomer>) {
    return this.patch('customers', id, toSnake(patch), (r) => toCamel<Customer>(r), 'Customer');
  }
  deleteCustomer(id: string) {
    return this.remove('customers', id, 'Customer');
  }

  /* ---------- Units ---------- */

  listUnits() {
    return this.all('units', (r) => toCamel<Unit>(r), 'unit_number');
  }
  pageUnits(q: ListQuery) {
    return this.page(LIST_CONFIG.units, q, (r) => toCamel<Unit>(r));
  }
  getUnit(id: string) {
    return this.getById('units', id, (r) => toCamel<Unit>(r));
  }
  createUnit(data: NewUnit) {
    return this.insert('units', data, (r) => toCamel<Unit>(r));
  }
  updateUnit(id: string, patch: Partial<NewUnit>) {
    return this.patch('units', id, toSnake(patch), (r) => toCamel<Unit>(r), 'Unit');
  }
  deleteUnit(id: string) {
    return this.remove('units', id, 'Unit');
  }

  /* ---------- Parts ---------- */

  listParts() {
    return this.all('parts', mapPart, 'part_number');
  }
  pageParts(q: ListQuery) {
    return this.page(LIST_CONFIG.parts, q, mapPart);
  }
  getPart(id: string) {
    return this.getById('parts', id, mapPart);
  }
  createPart(data: NewPart) {
    return this.insert('parts', data, mapPart);
  }
  updatePart(id: string, patch: Partial<NewPart>) {
    return this.patch('parts', id, toSnake(patch), mapPart, 'Part');
  }
  deletePart(id: string) {
    return this.remove('parts', id, 'Part');
  }
  async adjustPartStock(id: string, delta: number) {
    const { error } = await this.sb.rpc('adjust_part_stock', { p_part_id: id, p_delta: delta });
    if (error) this.fail(error, 'adjust stock');
  }

  listProviders() {
    return this.all('service_providers', mapProvider, 'name');
  }

  /* ---------- OTR ---------- */

  listIncidents() {
    return this.all('incidents', mapIncident, 'created_at');
  }
  pageIncidents(q: ListQuery) {
    return this.page(LIST_CONFIG.incidents, q, mapIncident);
  }
  getIncident(id: string) {
    return this.getById('incidents', id, mapIncident);
  }
  createIncident(data: NewIncident) {
    return this.insert('incidents', data, mapIncident);
  }
  updateIncident(id: string, patch: IncidentPatch) {
    return this.patch('incidents', id, this.stamp(patch), mapIncident, 'Incident');
  }
  deleteIncident(id: string) {
    return this.remove('incidents', id, 'Incident');
  }
  async listIncidentEvents(incidentId: string) {
    const { data, error } = await this.sb.from('incident_events').select('*').eq('incident_id', incidentId).order('at');
    if (error) this.fail(error, 'list incident events');
    return (data ?? []).map((r) => toCamel<IncidentEvent>(r));
  }
  addIncidentEvent(event: Omit<IncidentEvent, 'id' | 'at'>) {
    return this.insert('incident_events', event, (r) => toCamel<IncidentEvent>(r));
  }

  /* ---------- Shop: work orders ---------- */

  listWorkOrders() {
    return this.all('work_orders', mapWorkOrder, 'created_at', WORK_ORDER_SELECT);
  }
  pageWorkOrders(q: ListQuery) {
    return this.page(LIST_CONFIG.work_orders, q, mapWorkOrder, WORK_ORDER_SELECT);
  }
  getWorkOrder(id: string) {
    return this.getById('work_orders', id, mapWorkOrder, WORK_ORDER_SELECT);
  }
  async createWorkOrder(data: NewWorkOrder): Promise<WorkOrder> {
    const { parts, ...header } = data;
    const { id } = await this.insert('work_orders', header, (r) => ({ id: r.id as string }), 'id');
    if (parts.length) {
      const { error } = await this.sb
        .from('work_order_parts')
        .insert(parts.map((p) => toSnake({ ...p, workOrderId: id })));
      if (error) {
        // PostgREST has no multi-statement transaction: compensate.
        await this.sb.from('work_orders').delete().eq('id', id);
        this.fail(error, 'create work order parts');
      }
    }
    const created = await this.getWorkOrder(id);
    if (!created) throw new NotFoundError('Work order');
    return created;
  }
  updateWorkOrder(id: string, patch: WorkOrderPatch) {
    return this.patch('work_orders', id, this.stamp(patch), mapWorkOrder, 'Work order', WORK_ORDER_SELECT);
  }
  deleteWorkOrder(id: string) {
    // work_order_parts cascade; incidents/rail_alerts references are SET NULL.
    return this.remove('work_orders', id, 'Work order');
  }

  /* ---------- Shop: part items ---------- */

  getPartItem(itemId: string) {
    return this.getById('work_order_parts', itemId, mapPartItem);
  }
  addPartItem(workOrderId: string, item: NewPartItem) {
    return this.insert('work_order_parts', { ...item, workOrderId }, mapPartItem);
  }
  updatePartItem(itemId: string, patch: PartItemPatch) {
    return this.patch('work_order_parts', itemId, toSnake(patch), mapPartItem, 'Part item');
  }
  deletePartItem(itemId: string) {
    return this.remove('work_order_parts', itemId, 'Part item');
  }

  /* ---------- Rail ---------- */

  listRailAlerts() {
    return this.all('rail_alerts', (r) => toCamel<RailAlert>(r), 'created_at');
  }
  getRailAlert(id: string) {
    return this.getById('rail_alerts', id, (r) => toCamel<RailAlert>(r));
  }
  updateRailAlert(id: string, patch: RailAlertPatch) {
    return this.patch('rail_alerts', id, this.stamp(patch), (r) => toCamel<RailAlert>(r), 'Rail alert');
  }
  async listRailReadings(sinceHours: number) {
    const since = new Date(Date.now() - sinceHours * 3_600_000).toISOString();
    const { data, error } = await this.sb.from('rail_readings').select('*').gte('at', since).order('at');
    if (error) this.fail(error, 'list rail readings');
    return (data ?? []).map(mapReading);
  }

  /* ---------- Activity ---------- */

  async listActivity(filter: ActivityFilter = {}) {
    let q = this.sb.from('activity').select('*').order('at', { ascending: false }).limit(filter.limit ?? 50);
    if (filter.unitId) q = q.eq('unit_id', filter.unitId);
    const { data, error } = await q;
    if (error) this.fail(error, 'list activity');
    return (data ?? []).map((r) => toCamel<ActivityItem>(r));
  }
  addActivity(item: Omit<ActivityItem, 'id' | 'at'>) {
    return this.insert('activity', item, (r) => toCamel<ActivityItem>(r));
  }
}
