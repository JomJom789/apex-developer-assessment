import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { ISSUE_TYPE_LABEL, RAIL_ALERT_LABEL, UNIT_TYPE_LABEL } from '@apex/shared';
import { useUnitTimeline } from '../../api/resources';
import { Ident, IncidentStatusBadge, WorkOrderStatusBadge } from '../../components/status';
import { Badge, EmptyState, ErrorNote, Loading, Panel, PriorityBadge } from '../../components/ui';
import { formatDateTime } from '../../lib/format';
import { ActivityList } from '../activity/ActivityPage';

/** Improvement #1: one timeline per physical unit across every Apex app. */
export function UnitPage() {
  const { id = '' } = useParams();
  const { data, isPending, error } = useUnitTimeline(id);
  if (isPending) return <Loading />;
  if (error || !data) return <ErrorNote error={error ?? new Error('Unit not found')} />;
  const { unit, customer } = data;

  return (
    <div className="flex flex-col gap-5">
      <Link to="/fleet" className="inline-flex w-fit items-center gap-1.5 text-sm text-muted hover:text-fg"><ArrowLeft className="size-4" /> Fleet</Link>
      <header>
        <Ident className="text-5xl">{unit.unitNumber}</Ident>
        <p className="mt-2 text-sm text-muted">
          {UNIT_TYPE_LABEL[unit.type]} · {unit.year} {unit.make} {unit.model} · {customer?.name} · <span className="font-mono text-xs">{unit.vin}</span>
        </p>
      </header>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Panel title={`Work orders (${data.workOrders.length})`}>
          {data.workOrders.length === 0 ? <EmptyState title="No shop visits" /> : (
            <ul className="divide-y divide-line">
              {data.workOrders.map((w) => (
                <li key={w.id}><Link to={`/shop/work-orders/${w.id}`} className="flex flex-col gap-1 px-4 py-3 hover:bg-raised/60">
                  <span className="flex items-center justify-between"><Ident>{w.number}</Ident><WorkOrderStatusBadge status={w.status} /></span>
                  <span className="line-clamp-2 text-[13px] text-muted">{w.complaint}</span>
                  <span className="text-xs text-faint">{formatDateTime(w.createdAt)}</span>
                </Link></li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title={`Roadside incidents (${data.incidents.length})`}>
          {data.incidents.length === 0 ? <EmptyState title="No roadside calls" /> : (
            <ul className="divide-y divide-line">
              {data.incidents.map((i) => (
                <li key={i.id}><Link to={`/otr?incident=${i.id}`} className="flex flex-col gap-1 px-4 py-3 hover:bg-raised/60">
                  <span className="flex items-center justify-between"><Ident>{i.number}</Ident><IncidentStatusBadge status={i.status} /></span>
                  <span className="text-[13px] text-muted">{ISSUE_TYPE_LABEL[i.issueType]} · {i.location}</span>
                  <span className="text-xs text-faint">{formatDateTime(i.createdAt)}</span>
                </Link></li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title={`Rail alerts (${data.railAlerts.length})`}>
          {data.railAlerts.length === 0 ? <EmptyState title="No telemetry alerts" /> : (
            <ul className="divide-y divide-line">
              {data.railAlerts.map((a) => (
                <li key={a.id} className="flex flex-col gap-1 px-4 py-3">
                  <span className="flex items-center gap-2"><PriorityBadge priority={a.severity} /><span className="text-sm">{RAIL_ALERT_LABEL[a.type]}</span><Badge>{a.status}</Badge></span>
                  <span className="text-[13px] text-muted">{a.message}</span>
                  {(a.incidentId || a.workOrderId) && (
                    <span className="flex flex-wrap gap-3 text-xs">
                      {a.incidentId && <Link to={`/otr?incident=${a.incidentId}`} className="text-brand-strong hover:underline">→ Roadside incident</Link>}
                      {a.workOrderId && <Link to={`/shop/work-orders/${a.workOrderId}`} className="text-brand-strong hover:underline">→ Shop work order</Link>}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <Panel title="Timeline"><ActivityList items={data.activity} /></Panel>
    </div>
  );
}
