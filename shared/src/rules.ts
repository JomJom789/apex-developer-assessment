import type {
  IncidentStatus,
  IssueType,
  RailAlertType,
  Role,
  WorkOrder,
  WorkOrderPart,
  WorkOrderStatus,
  WorkOrderTotals,
} from './types';

/**
 * Business rules shared by client and server. The server enforces them; the
 * client uses the same tables to only show actions that will succeed.
 */

export const SHOP_LABOR_RATE = 145; // CAD / hour (fictional)
export const TAX_RATE = 0.13; // HST (Ontario) — configurable per location in production

/* ----------------------------------------------------------------------------
 * Status machines
 * ------------------------------------------------------------------------- */

export const INCIDENT_TRANSITIONS: Record<IncidentStatus, IncidentStatus[]> = {
  new: ['dispatched', 'cancelled'],
  dispatched: ['en_route', 'cancelled'],
  en_route: ['on_site', 'cancelled'],
  on_site: ['resolved'],
  resolved: [],
  sent_to_shop: [],
  cancelled: [],
};

/** Incidents that are still "live" in the OTR queue. */
export const ACTIVE_INCIDENT_STATUSES: IncidentStatus[] = [
  'new',
  'dispatched',
  'en_route',
  'on_site',
];

export function canTransitionIncident(from: IncidentStatus, to: IncidentStatus): boolean {
  return INCIDENT_TRANSITIONS[from].includes(to);
}

/** A roadside call can be handed to the shop at any point while it is active (e.g. towed in). */
export function canConvertIncident(status: IncidentStatus): boolean {
  return ACTIVE_INCIDENT_STATUSES.includes(status);
}

export const WORK_ORDER_TRANSITIONS: Record<WorkOrderStatus, WorkOrderStatus[]> = {
  open: ['in_progress'],
  in_progress: ['waiting_parts', 'completed'],
  waiting_parts: ['in_progress'],
  completed: ['invoiced', 'in_progress'],
  invoiced: [],
};

export function canTransitionWorkOrder(from: WorkOrderStatus, to: WorkOrderStatus): boolean {
  return WORK_ORDER_TRANSITIONS[from].includes(to);
}

/** Details and part items can be edited until the work order is invoiced. */
export function isWorkOrderEditable(status: WorkOrderStatus): boolean {
  return status !== 'invoiced';
}

/** Invoiced jobs are financial records and can't be deleted. */
export function canDeleteWorkOrder(status: WorkOrderStatus): boolean {
  return status !== 'invoiced';
}

/** Which roadside / repair issue a rail telemetry alert corresponds to. */
export const RAIL_ALERT_ISSUE: Record<RailAlertType, IssueType> = {
  temp_deviation: 'reefer_unit',
  unit_alarm: 'reefer_unit',
  low_fuel: 'reefer_unit',
  low_battery: 'lights_electrical',
  comms_lost: 'other',
};

/** How long a collaboration lock lives without a heartbeat. */
export const LOCK_TTL_MS = 90_000;
export const LOCK_HEARTBEAT_MS = 25_000;

export const PAGE_SIZES = [10, 20, 40, 50] as const;
export type PageSize = (typeof PAGE_SIZES)[number];

/* ----------------------------------------------------------------------------
 * Permissions (simulated RBAC)
 * ------------------------------------------------------------------------- */

export type Permission =
  | 'incident:create'
  | 'incident:update'
  | 'incident:convert'
  | 'workorder:create'
  | 'workorder:update'
  | 'workorder:delete'
  | 'workorder:invoice'
  | 'workorder:view_costing'
  | 'rail:manage'
  | 'incident:delete'
  | 'catalog:manage';

const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  owner: [
    'incident:create',
    'incident:delete',
    'workorder:delete',
    'catalog:manage',
    'incident:update',
    'incident:convert',
    'workorder:create',
    'workorder:update',
    'workorder:invoice',
    'workorder:view_costing',
    'rail:manage',
  ],
  dispatcher: [
    'incident:create',
    'incident:delete',
    'catalog:manage',
    'incident:update',
    'incident:convert',
    'workorder:create',
    'workorder:update',
    'workorder:view_costing',
    'rail:manage',
  ],
  // Technicians work the job: update status & lines, but don't invoice or see costing.
  technician: ['workorder:update'],
};

export function can(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

/* ----------------------------------------------------------------------------
 * Money
 * ------------------------------------------------------------------------- */

const round2 = (n: number) => Math.round(n * 100) / 100;

export function lineTotal(line: Pick<WorkOrderPart, 'quantity' | 'unitPrice'>): number {
  return round2(line.quantity * line.unitPrice);
}

export function computeTotals(
  wo: Pick<WorkOrder, 'laborHours' | 'laborRate'> & { parts: Pick<WorkOrderPart, 'quantity' | 'unitPrice'>[] },
): WorkOrderTotals {
  const labor = wo.laborHours * wo.laborRate;
  const parts = wo.parts.reduce((sum, p) => sum + p.quantity * p.unitPrice, 0);
  const subtotal = labor + parts;
  const tax = subtotal * TAX_RATE;
  return {
    labor: round2(labor),
    parts: round2(parts),
    subtotal: round2(subtotal),
    tax: round2(tax),
    total: round2(subtotal + tax),
  };
}
