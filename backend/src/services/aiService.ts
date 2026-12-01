import {
  ACTIVE_INCIDENT_STATUSES,
  ISSUE_TYPE_LABEL,
  RAIL_ALERT_ISSUE,
  RAIL_ALERT_LABEL,
  computeTotals,
  type Actor,
  type AiBriefing,
  type IssueType,
  type JobSuggestion,
  type RailAlertType,
} from '@apex/shared';
import type { Repository } from '../repositories';

/**
 * Apex AI — SIMULATED.
 * Everything here is deterministic and rule-based so the demo works offline
 * and is testable. The interface (briefing, line suggestions) is designed so
 * an LLM provider (e.g. Claude or Gemini via the server) can replace the
 * rules later without changing the UI.
 */

interface Recipe {
  labor: { description: string; hours: number }[];
  parts: { partNumber: string; quantity: number }[];
}

const ISSUE_RECIPES: Record<IssueType, Recipe> = {
  tire: {
    labor: [{ description: 'Tire & wheel replacement', hours: 1 }],
    parts: [{ partNumber: 'TIR-11R22.5-DR', quantity: 1 }],
  },
  brakes: {
    labor: [{ description: 'Brake inspection & adjustment', hours: 1.5 }],
    parts: [
      { partNumber: 'BRK-4707Q-KIT', quantity: 1 },
      { partNumber: 'BRK-CHB-3030', quantity: 1 },
    ],
  },
  air_leak: {
    labor: [{ description: 'Air system leak test & repair', hours: 1 }],
    parts: [
      { partNumber: 'AIR-GLAD-SET', quantity: 1 },
      { partNumber: 'AIR-LINE-15', quantity: 1 },
    ],
  },
  lights_electrical: {
    labor: [{ description: 'Electrical troubleshooting', hours: 1 }],
    parts: [
      { partNumber: 'ELC-LED-STT', quantity: 2 },
      { partNumber: 'ELC-7WAY-PLUG', quantity: 1 },
    ],
  },
  reefer_unit: {
    labor: [{ description: 'Reefer diagnostic', hours: 1.5 }],
    parts: [{ partNumber: 'RFR-BELT-SET', quantity: 1 }],
  },
  suspension: {
    labor: [{ description: 'Suspension inspection & air spring replacement', hours: 2 }],
    parts: [{ partNumber: 'SUS-AIRBAG-9781', quantity: 1 }],
  },
  landing_gear: {
    labor: [{ description: 'Landing gear repair', hours: 2 }],
    parts: [{ partNumber: 'LDG-GEAR-KIT', quantity: 1 }],
  },
  other: {
    labor: [{ description: 'Diagnostic — general', hours: 1 }],
    parts: [],
  },
};

export class AiService {
  constructor(private readonly repo: Repository) {}

  async suggestJob(issueType: IssueType): Promise<JobSuggestion> {
    const recipe = ISSUE_RECIPES[issueType];
    const catalogue = await this.repo.listParts();
    const parts = recipe.parts.flatMap((rp) => {
      const part = catalogue.find((p) => p.partNumber === rp.partNumber);
      return part
        ? [{
            partId: part.id,
            partNumber: part.partNumber,
            description: part.description,
            quantity: rp.quantity,
            unitPrice: part.unitPrice,
            onHand: part.onHand,
          }]
        : [];
    });
    const short = parts.filter((p) => p.onHand < p.quantity).map((p) => p.partNumber);
    return {
      laborHours: recipe.labor.reduce((h, l) => h + l.hours, 0),
      laborDescription: recipe.labor.map((l) => l.description).join('; '),
      parts,
      reason:
        `Typical for ${ISSUE_TYPE_LABEL[issueType].toLowerCase()} repairs` +
        (short.length ? ` · low stock: ${short.join(', ')}` : ''),
    };
  }

  suggestJobForRailAlert(type: RailAlertType) {
    return this.suggestJob(RAIL_ALERT_ISSUE[type]);
  }

  async briefing(actor: Actor, now = new Date()): Promise<AiBriefing> {
    const [units, incidents, workOrders, alerts, parts] = await Promise.all([
      this.repo.listUnits(),
      this.repo.listIncidents(),
      this.repo.listWorkOrders(),
      this.repo.listRailAlerts(),
      this.repo.listParts(),
    ]);
    const unitNo = (id: string) => units.find((u) => u.id === id)?.unitNumber ?? 'unit';
    const bullets: AiBriefing['bullets'] = [];

    const active = incidents.filter((i) => ACTIVE_INCIDENT_STATUSES.includes(i.status));
    const critical = active.filter((i) => i.priority === 'critical' && !i.providerId);
    for (const i of critical) {
      bullets.push({
        app: 'otr',
        text: `${i.number} (${unitNo(i.unitId)}) is critical with no provider assigned — ${ISSUE_TYPE_LABEL[i.issueType].toLowerCase()} near ${i.location.split(',')[0]}. Dispatch first.`,
        href: `/otr?incident=${i.id}`,
      });
    }
    const overdue = active.filter((i) => i.etaAt && Date.parse(i.etaAt) < now.getTime() && i.status !== 'on_site');
    for (const i of overdue) {
      const mins = Math.round((now.getTime() - Date.parse(i.etaAt!)) / 60000);
      bullets.push({
        app: 'otr',
        text: `${i.number}: provider is ${mins} min past ETA. Call to confirm or re-dispatch.`,
        href: `/otr?incident=${i.id}`,
      });
    }

    const railOpen = alerts.filter((a) => a.status === 'open');
    for (const a of railOpen) {
      const hasWo = a.workOrderId ? ' A work order already exists.' : ' Consider scheduling shop time on arrival.';
      bullets.push({
        app: 'rail',
        text: `${unitNo(a.unitId)}: ${RAIL_ALERT_LABEL[a.type].toLowerCase()} is unacknowledged.${hasWo}`,
        href: `/rail?unit=${a.unitId}`,
      });
    }

    const ready = workOrders.filter((w) => w.status === 'completed');
    if (ready.length && actor.role !== 'technician') {
      const value = ready.reduce((sum, w) => sum + computeTotals(w).total, 0);
      bullets.push({
        app: 'shop',
        text: `${ready.length} completed job${ready.length > 1 ? 's' : ''} worth $${value.toLocaleString('en-CA', { maximumFractionDigits: 0 })} can be invoiced today.`,
        href: '/shop?status=completed',
      });
    }
    const incoming = workOrders.filter((w) => w.status === 'open' && !w.checkedInAt);
    if (incoming.length) {
      bullets.push({
        app: 'shop',
        text: `${incoming.length} unit${incoming.length > 1 ? 's are' : ' is'} inbound (${incoming.map((w) => unitNo(w.unitId)).join(', ')}). Pre-stage parts and a bay.`,
        href: '/shop?status=open',
      });
    }
    const low = parts.filter((p) => p.onHand <= p.reorderPoint);
    if (low.length) {
      bullets.push({
        app: 'shop',
        text: `Reorder ${low.length} part${low.length > 1 ? 's' : ''}: ${low.map((p) => p.partNumber).slice(0, 4).join(', ')}${low.length > 4 ? '…' : ''}.`,
        href: '/shop?tab=parts',
      });
    }

    const urgent = critical.length + overdue.length + railOpen.filter((a) => a.severity === 'critical').length;
    const headline =
      urgent > 0
        ? `${urgent} urgent item${urgent > 1 ? 's' : ''} need action now, ${actor.name.split(' ')[0]}.`
        : `Operations are steady, ${actor.name.split(' ')[0]}. Nothing urgent right now.`;

    return { generatedAt: now.toISOString(), simulated: true, headline, bullets };
  }
}
