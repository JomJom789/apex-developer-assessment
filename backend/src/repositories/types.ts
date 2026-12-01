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

/**
 * Persistence boundary. Services depend only on this interface, so the same
 * business logic runs against the in-memory store (demo / tests) and Supabase
 * (deployed). Repositories do storage only — no business rules live here.
 */

export type NewIncident = Omit<Incident, 'id' | 'number' | 'createdAt' | 'updatedAt'>;
export type IncidentPatch = Partial<
  Pick<
    Incident,
    | 'status'
    | 'providerId'
    | 'etaAt'
    | 'priority'
    | 'workOrderId'
    | 'driverName'
    | 'driverPhone'
    | 'location'
    | 'issueType'
    | 'description'
  >
>;

export type NewPartItem = Omit<WorkOrderPart, 'id' | 'workOrderId' | 'createdAt'>;
export type PartItemPatch = Partial<Omit<NewPartItem, 'addedBy'>>;

export type NewWorkOrder = Omit<WorkOrder, 'id' | 'number' | 'createdAt' | 'updatedAt' | 'parts'> & {
  parts: NewPartItem[];
};
export type WorkOrderPatch = Partial<
  Pick<
    WorkOrder,
    'status' | 'technician' | 'bay' | 'priority' | 'complaint' | 'checkedInAt' | 'laborHours' | 'laborRate'
  >
>;

export type NewPart = Omit<Part, 'id'>;
export type NewUnit = Omit<Unit, 'id'>;
export type NewCustomer = Omit<Customer, 'id'>;

export type RailAlertPatch = Partial<Pick<RailAlert, 'status' | 'acknowledgedBy' | 'workOrderId' | 'incidentId'>>;

export interface ActivityFilter {
  unitId?: string;
  limit?: number;
}

export interface Repository {
  readonly kind: 'memory' | 'supabase';

  // Customers
  listCustomers(): Promise<Customer[]>;
  pageCustomers(q: ListQuery): Promise<Paginated<Customer>>;
  getCustomer(id: string): Promise<Customer | null>;
  createCustomer(data: NewCustomer): Promise<Customer>;
  updateCustomer(id: string, patch: Partial<NewCustomer>): Promise<Customer>;
  deleteCustomer(id: string): Promise<void>;

  // Units
  listUnits(): Promise<Unit[]>;
  pageUnits(q: ListQuery): Promise<Paginated<Unit>>;
  getUnit(id: string): Promise<Unit | null>;
  createUnit(data: NewUnit): Promise<Unit>;
  updateUnit(id: string, patch: Partial<NewUnit>): Promise<Unit>;
  deleteUnit(id: string): Promise<void>;

  // Parts catalogue
  listParts(): Promise<Part[]>;
  pageParts(q: ListQuery): Promise<Paginated<Part>>;
  getPart(id: string): Promise<Part | null>;
  createPart(data: NewPart): Promise<Part>;
  updatePart(id: string, patch: Partial<NewPart>): Promise<Part>;
  deletePart(id: string): Promise<void>;
  /** Atomic stock change (+ returns to stock, - consumes). */
  adjustPartStock(id: string, delta: number): Promise<void>;

  listProviders(): Promise<ServiceProvider[]>;

  // OTR
  listIncidents(): Promise<Incident[]>;
  pageIncidents(q: ListQuery): Promise<Paginated<Incident>>;
  getIncident(id: string): Promise<Incident | null>;
  createIncident(data: NewIncident): Promise<Incident>;
  updateIncident(id: string, patch: IncidentPatch): Promise<Incident>;
  deleteIncident(id: string): Promise<void>;
  listIncidentEvents(incidentId: string): Promise<IncidentEvent[]>;
  addIncidentEvent(event: Omit<IncidentEvent, 'id' | 'at'>): Promise<IncidentEvent>;

  // Shop — work order details
  listWorkOrders(): Promise<WorkOrder[]>;
  pageWorkOrders(q: ListQuery): Promise<Paginated<WorkOrder>>;
  getWorkOrder(id: string): Promise<WorkOrder | null>;
  createWorkOrder(data: NewWorkOrder): Promise<WorkOrder>;
  updateWorkOrder(id: string, patch: WorkOrderPatch): Promise<WorkOrder>;
  deleteWorkOrder(id: string): Promise<void>;

  // Shop — part items (separate table, linked by work_order_id)
  getPartItem(itemId: string): Promise<WorkOrderPart | null>;
  addPartItem(workOrderId: string, item: NewPartItem): Promise<WorkOrderPart>;
  updatePartItem(itemId: string, patch: PartItemPatch): Promise<WorkOrderPart>;
  deletePartItem(itemId: string): Promise<void>;

  // Rail
  listRailAlerts(): Promise<RailAlert[]>;
  getRailAlert(id: string): Promise<RailAlert | null>;
  updateRailAlert(id: string, patch: RailAlertPatch): Promise<RailAlert>;
  listRailReadings(sinceHours: number): Promise<RailReading[]>;

  // Activity
  listActivity(filter?: ActivityFilter): Promise<ActivityItem[]>;
  addActivity(item: Omit<ActivityItem, 'id' | 'at'>): Promise<ActivityItem>;
}
