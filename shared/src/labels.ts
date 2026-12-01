import type {
  AlertStatus,
  IncidentStatus,
  IssueType,
  Priority,
  RailAlertType,
  Role,
  UnitType,
  WorkOrderSource,
  WorkOrderStatus,
} from './types';

/** Human-readable labels, shared so the API's activity messages match the UI. */

export const ISSUE_TYPE_LABEL: Record<IssueType, string> = {
  tire: 'Tire',
  brakes: 'Brakes',
  air_leak: 'Air leak',
  lights_electrical: 'Lights / electrical',
  reefer_unit: 'Reefer unit',
  suspension: 'Suspension',
  landing_gear: 'Landing gear',
  other: 'Other',
};

export const INCIDENT_STATUS_LABEL: Record<IncidentStatus, string> = {
  new: 'New',
  dispatched: 'Dispatched',
  en_route: 'En route',
  on_site: 'On site',
  resolved: 'Resolved',
  sent_to_shop: 'Sent to shop',
  cancelled: 'Cancelled',
};

export const WORK_ORDER_STATUS_LABEL: Record<WorkOrderStatus, string> = {
  open: 'Open',
  in_progress: 'In progress',
  waiting_parts: 'Waiting parts',
  completed: 'Completed',
  invoiced: 'Invoiced',
};

export const WORK_ORDER_SOURCE_LABEL: Record<WorkOrderSource, string> = {
  walk_in: 'Walk-in',
  otr: 'OTR',
  rail: 'Rail',
};

export const PRIORITY_LABEL: Record<Priority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};

export const PRIORITY_RANK: Record<Priority, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

export const RAIL_ALERT_LABEL: Record<RailAlertType, string> = {
  temp_deviation: 'Temperature deviation',
  low_fuel: 'Low fuel',
  low_battery: 'Low battery',
  unit_alarm: 'Unit alarm',
  comms_lost: 'Communication lost',
};

export const ALERT_STATUS_LABEL: Record<AlertStatus, string> = {
  open: 'Open',
  acknowledged: 'Acknowledged',
  resolved: 'Resolved',
};

export const UNIT_TYPE_LABEL: Record<UnitType, string> = {
  dry_van: 'Dry van',
  reefer_trailer: 'Reefer trailer',
  rail_reefer: 'Rail reefer',
  flatbed: 'Flatbed',
};

export const ROLE_LABEL: Record<Role, string> = {
  owner: 'Owner',
  dispatcher: 'Dispatcher',
  technician: 'Technician',
};
