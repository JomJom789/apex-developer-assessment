import { BrainCircuit, TrainFront, Truck, Wrench, type LucideIcon } from 'lucide-react';
import {
  INCIDENT_STATUS_LABEL,
  WORK_ORDER_STATUS_LABEL,
  type AppKey,
  type IncidentStatus,
  type WorkOrderStatus,
} from '@apex/shared';
import { Badge, type Tone } from './ui';

/** App identity: icon + name. Apps are told apart by icon/name; colour is reserved for status. */
export const APPS: Record<AppKey, { name: string; icon: LucideIcon; href: string; blurb: string }> = {
  shop: { name: 'Apex Shop', icon: Wrench, href: '/shop', blurb: 'Work orders, part items, inventory' },
  rail: { name: 'Apex Rail', icon: TrainFront, href: '/rail', blurb: 'Rail reefer temperature, fuel, battery' },
  otr: { name: 'Apex OTR', icon: Truck, href: '/otr', blurb: 'Roadside breakdowns and dispatch' },
  ai: { name: 'Apex AI', icon: BrainCircuit, href: '/ai', blurb: 'Briefings and job suggestions' },
};

export const WO_STATUS_TONE: Record<WorkOrderStatus, Tone> = {
  open: 'sky',
  in_progress: 'amber',
  waiting_parts: 'red',
  completed: 'green',
  invoiced: 'neutral',
};

export const INCIDENT_STATUS_TONE: Record<IncidentStatus, Tone> = {
  new: 'red',
  dispatched: 'amber',
  en_route: 'amber',
  on_site: 'sky',
  resolved: 'green',
  sent_to_shop: 'green',
  cancelled: 'neutral',
};

export function WorkOrderStatusBadge({ status }: { status: WorkOrderStatus }) {
  return <Badge tone={WO_STATUS_TONE[status]}>{WORK_ORDER_STATUS_LABEL[status]}</Badge>;
}

export function IncidentStatusBadge({ status }: { status: IncidentStatus }) {
  return <Badge tone={INCIDENT_STATUS_TONE[status]}>{INCIDENT_STATUS_LABEL[status]}</Badge>;
}

/** Identifier set in the condensed "trailer marking" face. */
export function Ident({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  // Default size only when the caller doesn't set one (avoids conflicting text-* classes).
  const hasSize = /\btext-(xs|sm|base|lg|[2-9]?xl|\[)/.test(className);
  return <span className={`ident leading-none ${hasSize ? '' : 'text-[17px]'} ${className}`}>{children}</span>;
}
