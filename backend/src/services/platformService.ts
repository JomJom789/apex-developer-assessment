import {
  ISSUE_TYPE_LABEL,
  UNIT_TYPE_LABEL,
  WORK_ORDER_STATUS_LABEL,
  INCIDENT_STATUS_LABEL,
  type SearchResult,
  type UnitTimeline,
} from '@apex/shared';
import { NotFoundError } from '../lib/errors';
import type { Repository } from '../repositories';

const MAX_RESULTS = 12;

/** Cross-app features: global search (command palette) and the unit timeline. */
export class PlatformService {
  constructor(private readonly repo: Repository) {}

  async reference() {
    const [customers, units, providers, parts] = await Promise.all([
      this.repo.listCustomers(),
      this.repo.listUnits(),
      this.repo.listProviders(),
      this.repo.listParts(),
    ]);
    return { customers, units, providers, parts };
  }

  async search(query: string): Promise<SearchResult[]> {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const [units, customers, incidents, workOrders] = await Promise.all([
      this.repo.listUnits(),
      this.repo.listCustomers(),
      this.repo.listIncidents(),
      this.repo.listWorkOrders(),
    ]);
    const has = (...fields: (string | null | undefined)[]) =>
      fields.some((f) => f?.toLowerCase().includes(q));
    const unitNo = (id: string) => units.find((u) => u.id === id)?.unitNumber ?? '';
    const custName = (id: string) => customers.find((c) => c.id === id)?.name ?? '';

    const results: SearchResult[] = [];
    for (const u of units) {
      if (has(u.unitNumber, u.vin, u.make, custName(u.customerId))) {
        results.push({
          type: 'unit',
          id: u.id,
          title: u.unitNumber,
          subtitle: `${UNIT_TYPE_LABEL[u.type]} · ${custName(u.customerId)}`,
          href: `/units/${u.id}`,
        });
      }
    }
    for (const i of incidents) {
      if (has(i.number, i.driverName, i.location, i.description, unitNo(i.unitId))) {
        results.push({
          type: 'incident',
          id: i.id,
          title: `${i.number} · ${unitNo(i.unitId)}`,
          subtitle: `${ISSUE_TYPE_LABEL[i.issueType]} · ${INCIDENT_STATUS_LABEL[i.status]} · ${i.location}`,
          href: `/otr?incident=${i.id}`,
        });
      }
    }
    for (const w of workOrders) {
      if (has(w.number, w.complaint, w.technician, unitNo(w.unitId))) {
        results.push({
          type: 'work_order',
          id: w.id,
          title: `${w.number} · ${unitNo(w.unitId)}`,
          subtitle: `${WORK_ORDER_STATUS_LABEL[w.status]} · ${w.complaint}`,
          href: `/shop/work-orders/${w.id}`,
        });
      }
    }
    // Exact identifier matches first (e.g. typing "TR-204" or "WO-2304").
    const exact = (r: SearchResult) => (r.title.toLowerCase().startsWith(q) ? 0 : 1);
    return results.sort((a, b) => exact(a) - exact(b)).slice(0, MAX_RESULTS);
  }

  async unitTimeline(unitId: string): Promise<UnitTimeline> {
    const unit = await this.repo.getUnit(unitId);
    if (!unit) throw new NotFoundError('Unit');
    const [customers, incidents, workOrders, alerts, activity] = await Promise.all([
      this.repo.listCustomers(),
      this.repo.listIncidents(),
      this.repo.listWorkOrders(),
      this.repo.listRailAlerts(),
      this.repo.listActivity({ unitId, limit: 100 }),
    ]);
    const byNewest = <T extends { createdAt: string }>(a: T, b: T) => b.createdAt.localeCompare(a.createdAt);
    return {
      unit,
      customer: customers.find((c) => c.id === unit.customerId) ?? null,
      incidents: incidents.filter((i) => i.unitId === unitId).sort(byNewest),
      workOrders: workOrders.filter((w) => w.unitId === unitId).sort(byNewest),
      railAlerts: alerts.filter((a) => a.unitId === unitId).sort(byNewest),
      activity,
    };
  }
}
