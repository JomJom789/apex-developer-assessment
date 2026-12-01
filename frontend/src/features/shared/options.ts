import {
  INCIDENT_STATUS_LABEL,
  ISSUE_TYPE_LABEL,
  PRIORITY_LABEL,
  UNIT_TYPE_LABEL,
  WORK_ORDER_SOURCE_LABEL,
  WORK_ORDER_STATUS_LABEL,
} from '@apex/shared';

/** Turn a label map into <select> options. */
export const toOptions = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));

export const PRIORITY_OPTIONS = toOptions(PRIORITY_LABEL);
export const ISSUE_OPTIONS = toOptions(ISSUE_TYPE_LABEL);
export const WO_STATUS_OPTIONS = toOptions(WORK_ORDER_STATUS_LABEL);
export const WO_SOURCE_OPTIONS = toOptions(WORK_ORDER_SOURCE_LABEL);
export const INCIDENT_STATUS_OPTIONS = toOptions(INCIDENT_STATUS_LABEL);
export const UNIT_TYPE_OPTIONS = toOptions(UNIT_TYPE_LABEL);
