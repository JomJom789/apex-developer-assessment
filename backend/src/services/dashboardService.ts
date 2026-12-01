import {
  ACTIVE_INCIDENT_STATUSES,
  ISSUE_TYPE_LABEL,
  PRIORITY_RANK,
  RAIL_ALERT_LABEL,
  type Actor,
  type AppKey,
  type AppTile,
  type AttentionItem,
  type DashboardSummary,
  type IncomingUnit,
  type Priority,
} from '@apex/shared';
import type { Repository } from '../repositories';

/** Which apps each role cares about on the Command Centre (employee-specific dashboard). */
const ROLE_APPS: Record<Actor['role'], AppKey[]> = {
  owner: ['shop', 'rail', 'otr', 'ai'],
  dispatcher: ['otr', 'rail', 'shop', 'ai'],
  technician: ['shop'],
};

const MAX_ATTENTION = 8;

export class DashboardService {
  constructor(private readonly repo: Repository) {}

  async summary(actor: Actor, now = new Date()): Promise<DashboardSummary> {
    const [units, customers, incidents, workOrders, alerts, parts, activity] = await Promise.all([
      this.repo.listUnits(),
      this.repo.listCustomers(),
      this.repo.listIncidents(),
      this.repo.listWorkOrders(),
      this.repo.listRailAlerts(),
      this.repo.listParts(),
      this.repo.listActivity({ limit: 12 }),
    ]);
    const unitNo = (id: string) => units.find((u) => u.id === id)?.unitNumber ?? '—';
    const nowMs = now.getTime();

    /* ---------- OTR ---------- */
    const activeIncidents = incidents.filter((i) => ACTIVE_INCIDENT_STATUSES.includes(i.status));
    const unassigned = activeIncidents.filter((i) => i.status === 'new' && !i.providerId);
    const overdue = activeIncidents.filter(
      (i) => (i.status === 'dispatched' || i.status === 'en_route') && i.etaAt && Date.parse(i.etaAt) < nowMs,
    );

    /* ---------- Shop ---------- */
    const activeWOs = workOrders.filter((w) => w.status !== 'invoiced');
    const incoming = workOrders.filter((w) => w.status === 'open' && !w.checkedInAt);
    const readyToInvoice = workOrders.filter((w) => w.status === 'completed');
    const waitingParts = workOrders.filter((w) => w.status === 'waiting_parts');
    const lowStock = parts.filter((p) => p.onHand <= p.reorderPoint);

    /* ---------- Rail ---------- */
    const railUnits = units.filter((u) => u.type === 'rail_reefer');
    const openAlerts = alerts.filter((a) => a.status === 'open');
    const criticalAlerts = openAlerts.filter((a) => a.severity === 'critical');

    const tiles: AppTile[] = [
      {
        app: 'shop',
        headline: `${activeWOs.length} active jobs`,
        status: waitingParts.length || readyToInvoice.length ? 'attention' : 'ok',
        metrics: [
          { label: 'Incoming', value: incoming.length },
          { label: 'In progress', value: workOrders.filter((w) => w.status === 'in_progress').length },
          { label: 'Waiting parts', value: waitingParts.length },
          { label: 'To invoice', value: readyToInvoice.length },
        ],
      },
      {
        app: 'rail',
        headline: openAlerts.length ? `${openAlerts.length} need attention` : `${railUnits.length} units healthy`,
        status: criticalAlerts.length ? 'critical' : openAlerts.length ? 'attention' : 'ok',
        metrics: [
          { label: 'Monitored', value: railUnits.length },
          { label: 'Open alerts', value: openAlerts.length },
          { label: 'Critical', value: criticalAlerts.length },
        ],
      },
      {
        app: 'otr',
        headline: `${activeIncidents.length} open calls`,
        status: unassigned.some((i) => i.priority === 'critical')
          ? 'critical'
          : unassigned.length || overdue.length
            ? 'attention'
            : 'ok',
        metrics: [
          { label: 'Unassigned', value: unassigned.length },
          { label: 'En route', value: activeIncidents.filter((i) => i.status === 'en_route').length },
          { label: 'ETA overdue', value: overdue.length },
        ],
      },
      {
        app: 'ai',
        headline: 'Briefing ready',
        status: 'ok',
        metrics: [{ label: 'Mode', value: 'Simulated' }],
      },
    ];

    /* ---------- Needs your attention ---------- */
    const attention: AttentionItem[] = [];
    for (const i of unassigned) {
      attention.push({
        id: `inc-unassigned-${i.id}`,
        kind: 'incident_unassigned',
        app: 'otr',
        severity: i.priority,
        title: `${i.number} needs a service provider`,
        detail: `${unitNo(i.unitId)} · ${ISSUE_TYPE_LABEL[i.issueType]} · ${i.location}`,
        href: `/otr?incident=${i.id}`,
        at: i.createdAt,
      });
    }
    for (const i of overdue) {
      attention.push({
        id: `inc-overdue-${i.id}`,
        kind: 'incident_overdue',
        app: 'otr',
        severity: 'high',
        title: `${i.number} provider ETA overdue`,
        detail: `${unitNo(i.unitId)} · follow up with the provider and driver`,
        href: `/otr?incident=${i.id}`,
        at: i.etaAt!,
      });
    }
    for (const a of openAlerts) {
      attention.push({
        id: `rail-${a.id}`,
        kind: 'rail_alert',
        app: 'rail',
        severity: a.severity,
        title: `${RAIL_ALERT_LABEL[a.type]} — ${unitNo(a.unitId)}`,
        detail: a.message,
        href: `/rail?unit=${a.unitId}`,
        at: a.createdAt,
      });
    }
    for (const w of incoming) {
      const late = w.expectedAt && Date.parse(w.expectedAt) < nowMs;
      attention.push({
        id: `wo-incoming-${w.id}`,
        kind: 'incoming_unit',
        app: 'shop',
        severity: late ? 'high' : 'medium',
        title: `${unitNo(w.unitId)} incoming for ${w.number}`,
        detail: late ? 'Expected arrival has passed — confirm with driver/tow' : 'Prepare bay and parts before arrival',
        href: `/shop/work-orders/${w.id}`,
        at: w.expectedAt ?? w.createdAt,
      });
    }
    if (readyToInvoice.length) {
      attention.push({
        id: 'wo-ready-to-invoice',
        kind: 'ready_to_invoice',
        app: 'shop',
        severity: 'medium',
        title: `${readyToInvoice.length} work order${readyToInvoice.length > 1 ? 's' : ''} ready to invoice`,
        detail: readyToInvoice.map((w) => w.number).join(', '),
        href: '/shop?status=completed',
        at: readyToInvoice[0].updatedAt,
      });
    }
    for (const w of waitingParts) {
      attention.push({
        id: `wo-parts-${w.id}`,
        kind: 'waiting_parts',
        app: 'shop',
        severity: w.priority === 'critical' || w.priority === 'high' ? 'medium' : 'low',
        title: `${w.number} waiting on parts`,
        detail: `${unitNo(w.unitId)} · ${w.complaint}`,
        href: `/shop/work-orders/${w.id}`,
        at: w.updatedAt,
      });
    }
    if (lowStock.length) {
      attention.push({
        id: 'parts-low-stock',
        kind: 'low_stock',
        app: 'shop',
        severity: 'low',
        title: `${lowStock.length} parts at or below reorder point`,
        detail: lowStock.slice(0, 3).map((p) => p.partNumber).join(', ') + (lowStock.length > 3 ? '…' : ''),
        href: '/shop?tab=parts',
        at: now.toISOString(),
      });
    }

    const allowed = ROLE_APPS[actor.role];
    const rank = (app: AppKey) => {
      const i = allowed.indexOf(app);
      return i === -1 ? 99 : i;
    };
    const sevRank = (s: Priority) => PRIORITY_RANK[s];
    const visibleAttention = attention
      .filter((a) => allowed.includes(a.app))
      .sort((a, b) => sevRank(a.severity) - sevRank(b.severity) || b.at.localeCompare(a.at))
      .slice(0, MAX_ATTENTION);

    const incomingUnits: IncomingUnit[] = incoming
      .sort((a, b) => (a.expectedAt ?? '').localeCompare(b.expectedAt ?? ''))
      .map((w) => ({
        workOrderId: w.id,
        workOrderNumber: w.number,
        unitId: w.unitId,
        unitNumber: unitNo(w.unitId),
        source: w.source,
        expectedAt: w.expectedAt,
        customerName: customers.find((c) => c.id === w.customerId)?.name ?? '—',
      }));

    return {
      generatedAt: now.toISOString(),
      // Every app stays reachable; the role's primary apps come first.
      tiles: tiles.sort((a, b) => rank(a.app) - rank(b.app)),
      attention: visibleAttention,
      incoming: incomingUnits,
      recentActivity: activity.filter((a) => a.app === 'platform' || allowed.includes(a.app as AppKey)),
    };
  }
}
