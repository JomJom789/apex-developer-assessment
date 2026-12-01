import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import type {
  ActivityItem,
  AiBriefing,
  ConvertIncidentInput,
  CreateIncidentInput,
  CreateWorkOrderInput,
  Customer,
  CustomerInput,
  DashboardSummary,
  Incident,
  IncidentEvent,
  IssueType,
  JobSuggestion,
  Paginated,
  Part,
  PartInput,
  PartItemInput,
  RailAlert,
  RailAlertToIncidentInput,
  RailAlertToWorkOrderInput,
  RailUnitStatus,
  SearchResult,
  ServiceProvider,
  Unit,
  UnitInput,
  UnitTimeline,
  UpdateIncidentInput,
  UpdatePartItemInput,
  UpdateRailAlertInput,
  UpdateWorkOrderInput,
  WorkOrder,
  WorkOrderPart,
} from '@apex/shared';
import { http } from '../lib/api';
import { markMilestone } from '../onboarding/milestones';
import { useSession } from '../lib/session';
import { createResource, useMutationFeedback, type ListParams } from './createResource';

/* ============================================================================
 * Generic CRUD resources
 * ========================================================================== */

export const workOrdersApi = createResource<WorkOrder, CreateWorkOrderInput, UpdateWorkOrderInput>({
  key: ['work-orders'],
  path: '/work-orders',
  label: 'Work order',
  describe: (w) => w.number,
});

export const partsApi = createResource<Part, PartInput>({
  key: ['parts'],
  path: '/parts',
  label: 'Part',
  describe: (p) => p.partNumber,
});

export const unitsApi = createResource<Unit, UnitInput>({
  key: ['units'],
  path: '/units',
  label: 'Unit',
  describe: (u) => u.unitNumber,
});

export const customersApi = createResource<Customer, CustomerInput>({
  key: ['customers'],
  path: '/customers',
  label: 'Customer',
  describe: (c) => c.name,
});

/* ============================================================================
 * Work order part items (separate table, separate lock)
 * ========================================================================== */

export function usePartItemMutations(workOrderId: string) {
  const fb = useMutationFeedback();
  const base = `/work-orders/${workOrderId}/parts`;
  return {
    add: useMutation({
      mutationFn: (input: PartItemInput) => http.post<WorkOrderPart>(base, input),
      onSuccess: (item) => {
        markMilestone('part_added');
        return fb.success(`${item.partNumber ?? item.description} added`);
      },
    }),
    update: useMutation({
      mutationFn: ({ itemId, input }: { itemId: string; input: UpdatePartItemInput }) =>
        http.patch<WorkOrderPart>(`${base}/${itemId}`, input),
      onSuccess: (item) => fb.success(`${item.partNumber ?? item.description} updated`),
    }),
    remove: useMutation({
      mutationFn: (itemId: string) => http.delete<WorkOrderPart>(`${base}/${itemId}`),
      onSuccess: (item) => fb.success(`${item.partNumber ?? item.description} removed`),
    }),
  };
}

/* ============================================================================
 * OTR incidents (create/update return the incident + its event log)
 * ========================================================================== */

export interface IncidentDetail {
  incident: Incident;
  events: IncidentEvent[];
}

export const incidentKeys = { all: ['incidents'] as const };

export function useIncidentList(params: ListParams) {
  return useQuery({
    queryKey: [...incidentKeys.all, 'list', params],
    queryFn: () => http.get<Paginated<Incident>>('/incidents', params),
    placeholderData: keepPreviousData,
  });
}

export function useIncident(id: string | null) {
  return useQuery({
    queryKey: [...incidentKeys.all, 'one', id],
    queryFn: () => http.get<IncidentDetail>(`/incidents/${id}`),
    enabled: !!id,
  });
}

export function useIncidentMutations() {
  const fb = useMutationFeedback();
  return {
    create: useMutation({
      mutationFn: (input: CreateIncidentInput) => http.post<IncidentDetail>('/incidents', input),
      onSuccess: (d) => {
        markMilestone('incident_created');
        return fb.success(`Incident ${d.incident.number} added`);
      },
    }),
    update: useMutation({
      mutationFn: ({ id, input }: { id: string; input: UpdateIncidentInput }) =>
        http.patch<IncidentDetail>(`/incidents/${id}`, input),
      onSuccess: (d) => fb.success(`Incident ${d.incident.number} updated`),
    }),
    remove: useMutation({
      mutationFn: (id: string) => http.delete<Incident>(`/incidents/${id}`),
      onSuccess: (i) => fb.success(`Incident ${i.number} deleted`),
    }),
    convert: useMutation({
      mutationFn: ({ id, input }: { id: string; input: ConvertIncidentInput }) =>
        http.post<{ incident: Incident; workOrder: WorkOrder }>(`/incidents/${id}/convert`, input),
      onSuccess: (r) => {
        markMilestone('incident_converted');
        return fb.success(`${r.incident.number} sent to the shop as ${r.workOrder.number}`, {
          to: `/shop/work-orders/${r.workOrder.id}`,
          label: `Open ${r.workOrder.number}`,
        });
      },
    }),
  };
}

/* ============================================================================
 * Rail
 * ========================================================================== */

export function useRailBoard() {
  return useQuery({ queryKey: ['rail'], queryFn: () => http.get<RailUnitStatus[]>('/rail/board') });
}

export function useRailMutations() {
  const fb = useMutationFeedback();
  return {
    updateAlert: useMutation({
      mutationFn: ({ id, input }: { id: string; input: UpdateRailAlertInput }) =>
        http.patch<RailAlert>(`/rail/alerts/${id}`, input),
      onSuccess: (a) => fb.success(`Alert ${a.status}`),
    }),
    toWorkOrder: useMutation({
      mutationFn: ({ id, input }: { id: string; input: RailAlertToWorkOrderInput }) =>
        http.post<{ alert: RailAlert; workOrder: WorkOrder }>(`/rail/alerts/${id}/work-order`, input),
      onSuccess: (r) =>
        fb.success(`Work order ${r.workOrder.number} added`, {
          to: `/shop/work-orders/${r.workOrder.id}`,
          label: `Open ${r.workOrder.number}`,
        }),
    }),
    toIncident: useMutation({
      mutationFn: ({ id, input }: { id: string; input: RailAlertToIncidentInput }) =>
        http.post<{ alert: RailAlert; incident: Incident }>(`/rail/alerts/${id}/incident`, input),
      onSuccess: (r) =>
        fb.success(`Incident ${r.incident.number} added`, {
          to: `/otr?incident=${r.incident.id}`,
          label: `Open ${r.incident.number}`,
        }),
    }),
  };
}

/* ============================================================================
 * Platform: reference data, dashboard, search, activity, AI
 * ========================================================================== */

export interface ReferenceData {
  customers: Customer[];
  units: Unit[];
  providers: ServiceProvider[];
  parts: Part[];
}

export function useReference() {
  return useQuery({
    queryKey: ['reference'],
    queryFn: () => http.get<ReferenceData>('/reference'),
    staleTime: 30_000,
  });
}

/** O(1) lookups by id, derived from reference data. */
export function useLookups() {
  const { data } = useReference();
  return useMemo(() => {
    const units = new Map(data?.units.map((u) => [u.id, u]));
    const customers = new Map(data?.customers.map((c) => [c.id, c]));
    const providers = new Map(data?.providers.map((p) => [p.id, p]));
    const parts = new Map(data?.parts.map((p) => [p.id, p]));
    return {
      data,
      unit: (id?: string | null) => (id ? units.get(id) : undefined),
      customer: (id?: string | null) => (id ? customers.get(id) : undefined),
      provider: (id?: string | null) => (id ? providers.get(id) : undefined),
      part: (id?: string | null) => (id ? parts.get(id) : undefined),
      unitNumber: (id?: string | null) => (id ? (units.get(id)?.unitNumber ?? '—') : '—'),
    };
  }, [data]);
}

export function useDashboard() {
  const { actor } = useSession();
  return useQuery({
    queryKey: ['dashboard', actor.role],
    queryFn: () => http.get<DashboardSummary>('/dashboard'),
    refetchInterval: 60_000, // real-time events refresh it sooner; this is a safety net
  });
}

export function useBriefing() {
  const { actor } = useSession();
  return useQuery({ queryKey: ['briefing', actor.role], queryFn: () => http.get<AiBriefing>('/ai/briefing') });
}

export function useJobSuggestion(issueType: IssueType | null) {
  return useQuery({
    queryKey: ['suggest', issueType],
    queryFn: () => http.get<JobSuggestion>('/ai/suggest-job', { issueType: issueType! }),
    enabled: !!issueType,
  });
}

export function useRailJobSuggestion(alertId: string | null) {
  return useQuery({
    queryKey: ['suggest', 'rail', alertId],
    queryFn: () => http.get<JobSuggestion | null>(`/ai/suggest-job/rail/${alertId}`),
    enabled: !!alertId,
  });
}

export function useActivity(unitId?: string) {
  return useQuery({
    queryKey: ['activity', unitId ?? 'all'],
    queryFn: () => http.get<ActivityItem[]>('/activity', { limit: 100, unitId }),
  });
}

export function useSearch(q: string) {
  return useQuery({
    queryKey: ['search', q],
    queryFn: () => http.get<SearchResult[]>('/search', { q }),
    enabled: q.trim().length >= 2,
    placeholderData: keepPreviousData,
  });
}

export function useUnitTimeline(id: string) {
  return useQuery({ queryKey: ['timeline', id], queryFn: () => http.get<UnitTimeline>(`/units/${id}/timeline`) });
}
