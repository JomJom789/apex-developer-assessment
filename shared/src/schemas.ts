import { z } from 'zod';
import { PAGE_SIZES } from './rules';

/**
 * Request schemas. The server validates every request with these (body, query,
 * params); the client validates forms with the same schemas before submitting,
 * so both sides always agree on what is valid.
 */

/* ---------- Primitives ---------- */

export const priorityEnum = z.enum(['low', 'medium', 'high', 'critical']);
export const issueTypeEnum = z.enum([
  'tire',
  'brakes',
  'air_leak',
  'lights_electrical',
  'reefer_unit',
  'suspension',
  'landing_gear',
  'other',
]);
export const incidentStatusEnum = z.enum([
  'new',
  'dispatched',
  'en_route',
  'on_site',
  'resolved',
  'sent_to_shop',
  'cancelled',
]);
export const workOrderStatusEnum = z.enum(['open', 'in_progress', 'waiting_parts', 'completed', 'invoiced']);
export const workOrderSourceEnum = z.enum(['walk_in', 'otr', 'rail']);
export const unitTypeEnum = z.enum(['dry_van', 'reefer_trailer', 'rail_reefer', 'flatbed']);
export const lockScopeEnum = z.enum(['details', 'parts']);
export const lockResourceEnum = z.enum(['work_order', 'incident', 'part', 'unit', 'customer']);
/** Socket payload naming one lock. Only work orders have a separate "parts" scope. */
export const lockTargetSchema = z
  .object({ resource: lockResourceEnum, entityId: z.string().min(1).max(64), scope: lockScopeEnum })
  .refine((t) => t.scope === 'details' || t.resource === 'work_order', { message: 'Only work orders have a parts scope' });

const isoDate = z.iso.datetime({ offset: true });
/** Accepts "" from forms and turns it into null. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .nullable();

export const idParamSchema = z.object({ id: z.string().min(1).max(64) });
export const partItemParamSchema = z.object({
  id: z.string().min(1).max(64),
  itemId: z.string().min(1).max(64),
});

/* ---------- List queries (search / sort / filter / pagination) ---------- */

/**
 * Builds a strict list-query schema. Sort fields and filter values are
 * whitelisted per resource — they are mapped to known DB columns server-side,
 * so user input never becomes part of a SQL identifier.
 */
export function makeListQuerySchema<
  S extends readonly [string, ...string[]],
  F extends z.ZodRawShape,
>(sortFields: S, filters: F, defaultSort: S[number], defaultOrder: 'asc' | 'desc' = 'desc') {
  return z.object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce
      .number()
      .int()
      .refine((n) => (PAGE_SIZES as readonly number[]).includes(n), 'Page size must be 10, 20, 40 or 50')
      .default(10),
    search: z.string().trim().max(100).optional().transform((v) => v || undefined),
    sort: z.enum(sortFields).default(defaultSort),
    order: z.enum(['asc', 'desc']).default(defaultOrder),
    ...filters,
  });
}

export const WORK_ORDER_SORTS = ['number', 'createdAt', 'updatedAt', 'priority', 'status', 'expectedAt'] as const;
export const workOrderListQuerySchema = makeListQuerySchema(
  WORK_ORDER_SORTS,
  {
    status: workOrderStatusEnum.optional(),
    priority: priorityEnum.optional(),
    source: workOrderSourceEnum.optional(),
  },
  'createdAt',
);
export type WorkOrderListQuery = z.infer<typeof workOrderListQuerySchema>;

export const INCIDENT_SORTS = ['number', 'createdAt', 'updatedAt', 'priority', 'status'] as const;
export const incidentListQuerySchema = makeListQuerySchema(
  INCIDENT_SORTS,
  {
    status: incidentStatusEnum.optional(),
    priority: priorityEnum.optional(),
    issueType: issueTypeEnum.optional(),
  },
  'createdAt',
);
export type IncidentListQuery = z.infer<typeof incidentListQuerySchema>;

export const PART_SORTS = ['partNumber', 'description', 'category', 'unitPrice', 'onHand'] as const;
export const partListQuerySchema = makeListQuerySchema(
  PART_SORTS,
  { category: z.string().trim().max(40).optional() },
  'partNumber',
  'asc',
);
export type PartListQuery = z.infer<typeof partListQuerySchema>;

export const UNIT_SORTS = ['unitNumber', 'type', 'year', 'make'] as const;
export const unitListQuerySchema = makeListQuerySchema(
  UNIT_SORTS,
  { type: unitTypeEnum.optional(), customerId: z.string().max(64).optional() },
  'unitNumber',
  'asc',
);
export type UnitListQuery = z.infer<typeof unitListQuerySchema>;

export const CUSTOMER_SORTS = ['name', 'contactName'] as const;
export const customerListQuerySchema = makeListQuerySchema(CUSTOMER_SORTS, {}, 'name', 'asc');
export type CustomerListQuery = z.infer<typeof customerListQuerySchema>;

/** Generic shape the repositories receive after validation. */
export interface ListQuery {
  page: number;
  pageSize: number;
  search?: string;
  sort: string;
  order: 'asc' | 'desc';
  filters: Record<string, string | undefined>;
}

/* ---------- OTR incidents ---------- */

export const incidentFieldsSchema = z.object({
  unitId: z.string().min(1, 'Select a unit'),
  driverName: z.string().trim().min(2, 'Driver name is required').max(80),
  driverPhone: z
    .string()
    .trim()
    .min(7, 'Enter a phone number')
    .max(30)
    .regex(/^[0-9+()\-.\s]+$/, 'Use digits, spaces and + ( ) - only'),
  location: z.string().trim().min(3, 'Location is required').max(160),
  issueType: issueTypeEnum,
  description: z.string().trim().min(5, 'Describe the problem (5+ characters)').max(1000),
  priority: priorityEnum,
});
export const createIncidentSchema = incidentFieldsSchema;
export type CreateIncidentInput = z.input<typeof createIncidentSchema>;

const atLeastOne = <T extends Record<string, unknown>>(v: T) => Object.values(v).some((x) => x !== undefined);

/** Edit + workflow update (status, provider, ETA, note) in one schema. */
export const updateIncidentSchema = incidentFieldsSchema
  .omit({ unitId: true })
  .partial()
  .extend({
    status: incidentStatusEnum.optional(),
    providerId: z.string().min(1).nullable().optional(),
    etaAt: isoDate.nullable().optional(),
    note: z.string().trim().min(1).max(1000).optional(),
  })
  .refine(atLeastOne, { message: 'Nothing to update' });
export type UpdateIncidentInput = z.input<typeof updateIncidentSchema>;

/* ---------- Shop: work orders (details) ---------- */

const laborHours = z.coerce.number().min(0, 'Hours cannot be negative').max(500);
const laborRate = z.coerce.number().min(0, 'Rate cannot be negative').max(1000);

const partItemFields = {
  partId: z.string().min(1).nullable(),
  description: z.string().trim().min(1, 'Description is required').max(200),
  quantity: z.coerce.number().positive('Quantity must be greater than 0').max(1000),
  unitPrice: z.coerce.number().min(0, 'Price cannot be negative').max(100_000),
};

export const partItemInputSchema = z.object({ ...partItemFields, partId: partItemFields.partId.default(null) });
export type PartItemInput = z.input<typeof partItemInputSchema>;

// Built from the raw fields (no defaults) so a partial update never resets partId.
export const updatePartItemSchema = z
  .object(partItemFields)
  .partial()
  .refine(atLeastOne, { message: 'Nothing to update' });
export type UpdatePartItemInput = z.input<typeof updatePartItemSchema>;

export const createWorkOrderSchema = z.object({
  unitId: z.string().min(1, 'Select a unit'),
  complaint: z.string().trim().min(5, 'Describe the job (5+ characters)').max(1000),
  priority: priorityEnum.default('medium'),
  technician: optionalText(80).default(null),
  bay: optionalText(20).default(null),
  laborHours: laborHours.default(0),
  laborRate: laborRate.optional(),
  parts: z.array(partItemInputSchema).max(100).default([]),
});
export type CreateWorkOrderInput = z.input<typeof createWorkOrderSchema>;

/** Details only — part items have their own endpoints (and their own lock). */
export const updateWorkOrderSchema = z
  .object({
    complaint: z.string().trim().min(5, 'Describe the job (5+ characters)').max(1000).optional(),
    status: workOrderStatusEnum.optional(),
    priority: priorityEnum.optional(),
    technician: optionalText(80).optional(),
    bay: optionalText(20).optional(),
    laborHours: laborHours.optional(),
    laborRate: laborRate.optional(),
    checkIn: z.literal(true).optional(),
  })
  .refine(atLeastOne, { message: 'Nothing to update' });
export type UpdateWorkOrderInput = z.input<typeof updateWorkOrderSchema>;

/** OTR incident -> Shop work order hand-off. */
export const convertIncidentSchema = z.object({
  complaint: z.string().trim().min(5, 'Describe the job (5+ characters)').max(1000),
  expectedAt: isoDate.nullable().default(null),
  technician: optionalText(80).default(null),
  bay: optionalText(20).default(null),
  laborHours: laborHours.default(0),
  parts: z.array(partItemInputSchema).max(100).default([]),
});
export type ConvertIncidentInput = z.input<typeof convertIncidentSchema>;

/* ---------- Catalogue: parts, units, customers ---------- */

export const partSchema = z.object({
  partNumber: z
    .string()
    .trim()
    .min(2, 'Part number is required')
    .max(40)
    .regex(/^[A-Za-z0-9.\-_/]+$/, 'Letters, numbers and - . _ / only')
    .transform((v) => v.toUpperCase()),
  description: z.string().trim().min(2, 'Description is required').max(200),
  category: z.string().trim().min(2, 'Category is required').max(40),
  unitPrice: z.coerce.number().min(0, 'Price cannot be negative').max(100_000),
  onHand: z.coerce.number().int('Whole numbers only').min(0).max(100_000),
  reorderPoint: z.coerce.number().int('Whole numbers only').min(0).max(100_000),
});
export type PartInput = z.input<typeof partSchema>;
export const updatePartSchema = partSchema.partial().refine(atLeastOne, { message: 'Nothing to update' });

export const unitSchema = z.object({
  unitNumber: z
    .string()
    .trim()
    .min(2, 'Unit number is required')
    .max(20)
    .regex(/^[A-Za-z0-9-]+$/, 'Letters, numbers and - only')
    .transform((v) => v.toUpperCase()),
  type: unitTypeEnum,
  customerId: z.string().min(1, 'Select a customer'),
  make: z.string().trim().min(1, 'Make is required').max(40),
  model: z.string().trim().min(1, 'Model is required').max(40),
  year: z.coerce.number().int().min(1980, 'Year looks too old').max(new Date().getFullYear() + 1, 'Year is in the future'),
  vin: z.string().trim().min(5, 'VIN / reporting mark is required').max(30),
});
export type UnitInput = z.input<typeof unitSchema>;
export const updateUnitSchema = unitSchema.partial().refine(atLeastOne, { message: 'Nothing to update' });

export const customerSchema = z.object({
  name: z.string().trim().min(2, 'Company name is required').max(100),
  contactName: z.string().trim().min(2, 'Contact name is required').max(80),
  phone: z.string().trim().min(7, 'Enter a phone number').max(30).regex(/^[0-9+()\-.\s]+$/, 'Use digits, spaces and + ( ) - only'),
  email: z.email('Enter a valid email').max(120),
});
export type CustomerInput = z.input<typeof customerSchema>;
export const updateCustomerSchema = customerSchema.partial().refine(atLeastOne, { message: 'Nothing to update' });

/* ---------- Rail ---------- */

export const updateRailAlertSchema = z.object({ status: z.enum(['acknowledged', 'resolved']) });
export type UpdateRailAlertInput = z.infer<typeof updateRailAlertSchema>;

export const railAlertToWorkOrderSchema = z.object({
  complaint: z.string().trim().min(5, 'Describe the job (5+ characters)').max(1000),
  expectedAt: isoDate.nullable().default(null),
  laborHours: laborHours.default(0),
  parts: z.array(partItemInputSchema).max(100).default([]),
});
export type RailAlertToWorkOrderInput = z.input<typeof railAlertToWorkOrderSchema>;

/**
 * Rail -> OTR hand-off: dispatch roadside help to a railcar in transit or at a
 * yard (e.g. refuel a reefer before it runs dry). The unit comes from the alert;
 * the "driver" is the on-site contact (rail crew or terminal).
 */
export const railAlertToIncidentSchema = incidentFieldsSchema.omit({ unitId: true });
export type RailAlertToIncidentInput = z.input<typeof railAlertToIncidentSchema>;

/* ---------- Misc queries ---------- */

export const searchQuerySchema = z.object({ q: z.string().trim().max(100).default('') });
export const activityQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  unitId: z.string().max(64).optional(),
});
export const suggestQuerySchema = z.object({ issueType: issueTypeEnum });
