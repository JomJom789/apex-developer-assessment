/**
 * Domain types shared by the API (server) and the UI (client).
 * Keeping one source of truth means a schema change breaks the build on both
 * sides instead of failing silently at runtime.
 */

export type ISODate = string;

/* ----------------------------------------------------------------------------
 * Platform / identity
 * ------------------------------------------------------------------------- */

export type Role = 'owner' | 'dispatcher' | 'technician';

/**
 * The signed-in user. With Supabase Auth the server derives it from a verified
 * access token + the `profiles` table; in local demo mode it is a chosen persona.
 */
export interface Actor {
  name: string;
  role: Role;
  /** Supabase user id (absent in demo mode). */
  id?: string;
  email?: string;
}

/** How the API identifies users: verified Supabase sessions, or local demo personas. */
export type AuthMode = 'supabase' | 'demo';

export type AppKey = 'shop' | 'rail' | 'otr' | 'ai';

/* ----------------------------------------------------------------------------
 * Reference data
 * ------------------------------------------------------------------------- */

export interface Customer {
  id: string;
  name: string;
  contactName: string;
  phone: string;
  email: string;
}

export type UnitType = 'dry_van' | 'reefer_trailer' | 'rail_reefer' | 'flatbed';

export interface Unit {
  id: string;
  unitNumber: string;
  type: UnitType;
  customerId: string;
  make: string;
  model: string;
  year: number;
  vin: string;
}

export interface ServiceProvider {
  id: string;
  name: string;
  city: string;
  region: string;
  services: IssueType[];
  phone: string;
  rating: number;
  avgResponseMins: number;
}

export interface Part {
  id: string;
  partNumber: string;
  description: string;
  category: string;
  unitPrice: number;
  onHand: number;
  reorderPoint: number;
}

/* ----------------------------------------------------------------------------
 * Apex OTR — roadside incidents
 * ------------------------------------------------------------------------- */

export type Priority = 'low' | 'medium' | 'high' | 'critical';

export type IssueType =
  | 'tire'
  | 'brakes'
  | 'air_leak'
  | 'lights_electrical'
  | 'reefer_unit'
  | 'suspension'
  | 'landing_gear'
  | 'other';

export type IncidentStatus =
  | 'new'
  | 'dispatched'
  | 'en_route'
  | 'on_site'
  | 'resolved'
  | 'sent_to_shop'
  | 'cancelled';

export type IncidentSource = 'phone' | 'portal' | 'rail_alert';

export interface Incident {
  id: string;
  number: string;
  unitId: string;
  customerId: string;
  driverName: string;
  driverPhone: string;
  location: string;
  issueType: IssueType;
  description: string;
  priority: Priority;
  status: IncidentStatus;
  source: IncidentSource;
  providerId: string | null;
  etaAt: ISODate | null;
  workOrderId: string | null;
  railAlertId: string | null;
  createdBy: string;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export type IncidentEventType =
  | 'created'
  | 'status_change'
  | 'provider_assigned'
  | 'note'
  | 'converted';

export interface IncidentEvent {
  id: string;
  incidentId: string;
  type: IncidentEventType;
  message: string;
  actor: string;
  at: ISODate;
}

/* ----------------------------------------------------------------------------
 * Apex Shop — work orders
 * ------------------------------------------------------------------------- */

export type WorkOrderStatus =
  | 'open'
  | 'in_progress'
  | 'waiting_parts'
  | 'completed'
  | 'invoiced';

export type WorkOrderSource = 'walk_in' | 'otr' | 'rail';

/**
 * A part item on a work order. Stored in its own table (`work_order_parts`)
 * so part items can be edited independently of — and concurrently with —
 * the work order details.
 */
export interface WorkOrderPart {
  id: string;
  workOrderId: string;
  /** Catalogue part, or null for a non-stock / sublet item. */
  partId: string | null;
  partNumber: string | null;
  description: string;
  quantity: number;
  unitPrice: number;
  addedBy: string;
  createdAt: ISODate;
}

export interface WorkOrder {
  id: string;
  number: string;
  unitId: string;
  customerId: string;
  source: WorkOrderSource;
  incidentId: string | null;
  railAlertId: string | null;
  /** Description of the job / customer complaint. */
  complaint: string;
  priority: Priority;
  status: WorkOrderStatus;
  technician: string | null;
  bay: string | null;
  /** Labour estimate (hours) and rate ($/h) — the "price" side of the details. */
  laborHours: number;
  laborRate: number;
  /** When the unit is expected at the shop (set on OTR/Rail hand-off). */
  expectedAt: ISODate | null;
  /** When the unit physically arrived at the shop. */
  checkedInAt: ISODate | null;
  parts: WorkOrderPart[];
  createdBy: string;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface WorkOrderTotals {
  labor: number;
  parts: number;
  subtotal: number;
  tax: number;
  total: number;
}

/* ----------------------------------------------------------------------------
 * Apex Rail — reefer telemetry (simulated)
 * ------------------------------------------------------------------------- */

export type ReeferMode = 'running' | 'defrost' | 'off' | 'alarm';

export interface RailReading {
  unitId: string;
  at: ISODate;
  setpointC: number;
  returnAirC: number;
  fuelPct: number;
  batteryV: number;
  mode: ReeferMode;
  location: string;
}

export type RailAlertType =
  | 'temp_deviation'
  | 'low_fuel'
  | 'low_battery'
  | 'unit_alarm'
  | 'comms_lost';

export type AlertStatus = 'open' | 'acknowledged' | 'resolved';

export interface RailAlert {
  id: string;
  unitId: string;
  type: RailAlertType;
  severity: Priority;
  message: string;
  status: AlertStatus;
  acknowledgedBy: string | null;
  workOrderId: string | null;
  /** OTR roadside incident raised from this alert (e.g. low fuel in transit). */
  incidentId: string | null;
  createdAt: ISODate;
  updatedAt: ISODate;
}

/** Rail unit with its latest reading and open alerts, for the Rail board. */
export interface RailUnitStatus {
  unit: Unit;
  latest: RailReading | null;
  history: RailReading[];
  openAlerts: RailAlert[];
}

/* ----------------------------------------------------------------------------
 * Cross-app
 * ------------------------------------------------------------------------- */

export type EntityType = 'incident' | 'work_order' | 'rail_alert' | 'unit';

export interface ActivityItem {
  id: string;
  app: AppKey | 'platform';
  entityType: EntityType;
  entityId: string;
  unitId: string | null;
  message: string;
  actor: string;
  at: ISODate;
}

export type AttentionKind =
  | 'incident_unassigned'
  | 'incident_overdue'
  | 'incoming_unit'
  | 'ready_to_invoice'
  | 'waiting_parts'
  | 'rail_alert'
  | 'low_stock';

export interface AttentionItem {
  id: string;
  kind: AttentionKind;
  app: AppKey;
  severity: Priority;
  title: string;
  detail: string;
  /** Client route to act on the item. */
  href: string;
  at: ISODate;
}

export interface AppTile {
  app: AppKey;
  headline: string;
  status: 'ok' | 'attention' | 'critical' | 'offline';
  metrics: { label: string; value: number | string }[];
}

export interface IncomingUnit {
  workOrderId: string;
  workOrderNumber: string;
  unitId: string;
  unitNumber: string;
  source: WorkOrderSource;
  expectedAt: ISODate | null;
  customerName: string;
}

export interface DashboardSummary {
  generatedAt: ISODate;
  tiles: AppTile[];
  attention: AttentionItem[];
  incoming: IncomingUnit[];
  recentActivity: ActivityItem[];
}

export interface SearchResult {
  type: EntityType;
  id: string;
  title: string;
  subtitle: string;
  href: string;
}

/** Everything that has happened to one physical unit, across all apps. */
export interface UnitTimeline {
  unit: Unit;
  customer: Customer | null;
  incidents: Incident[];
  workOrders: WorkOrder[];
  railAlerts: RailAlert[];
  activity: ActivityItem[];
}

export interface PartSuggestion {
  partId: string;
  partNumber: string;
  description: string;
  quantity: number;
  unitPrice: number;
  onHand: number;
}

/** Simulated AI suggestion used to pre-fill a work order on hand-off. */
export interface JobSuggestion {
  laborHours: number;
  laborDescription: string;
  parts: PartSuggestion[];
  reason: string;
}

export interface AiBriefing {
  generatedAt: ISODate;
  /** Always true in this prototype: briefings are rule-based, not a live LLM. */
  simulated: true;
  headline: string;
  bullets: { app: AppKey; text: string; href?: string }[];
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}

/* ----------------------------------------------------------------------------
 * Lists, pagination
 * ------------------------------------------------------------------------- */

export type SortOrder = 'asc' | 'desc';

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

/* ----------------------------------------------------------------------------
 * Real-time collaboration (Socket.io)
 * ------------------------------------------------------------------------- */

/** Everything that can be edited in the app — each one is locked while someone edits it. */
export type LockResource = 'work_order' | 'incident' | 'part' | 'unit' | 'customer';

/**
 * Edit scope within an item. Work orders have two independent scopes (details and
 * part items) so two people can work on one at once; everything else uses `details`.
 */
export type LockScope = 'details' | 'parts';

/** What a lock is on. */
export interface LockTarget {
  resource: LockResource;
  entityId: string;
  scope: LockScope;
}

export interface LockInfo extends LockTarget {
  clientId: string;
  /** Supabase user id of the editor (absent in demo mode). */
  userId?: string;
  userName: string;
  role: Role;
  acquiredAt: ISODate;
  expiresAt: ISODate;
}

export type DataEntity =
  | 'work_order'
  | 'work_order_part'
  | 'incident'
  | 'part'
  | 'unit'
  | 'customer'
  | 'rail_alert'
  | 'activity';

export interface DataChangedEvent {
  entity: DataEntity;
  action: 'created' | 'updated' | 'deleted';
  id: string;
  /** Parent work order for part-item changes. */
  workOrderId?: string;
  actor: string;
  clientId: string | null;
  label?: string;
}

export interface ServerToClientEvents {
  'data:changed': (e: DataChangedEvent) => void;
  'locks:snapshot': (locks: LockInfo[]) => void;
  'lock:changed': (e: LockTarget & { lock: LockInfo | null }) => void;
}

export type LockAck =
  | { ok: true; lock: LockInfo }
  | { ok: false; reason: 'held' | 'invalid' | 'rate_limited'; heldBy?: LockInfo };

export interface ClientToServerEvents {
  'lock:acquire': (p: LockTarget, ack: (r: LockAck) => void) => void;
  'lock:release': (p: LockTarget) => void;
  'lock:heartbeat': (p: LockTarget) => void;
}

export interface SocketAuth {
  clientId: string;
  /** Supabase access token (auth mode "supabase"). */
  token?: string;
  /** Demo persona (auth mode "demo" only; ignored otherwise). */
  name?: string;
  role?: Role;
}
