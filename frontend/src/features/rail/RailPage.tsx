import clsx from 'clsx';
import { BatteryLow, Fuel, Thermometer } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  can,
  RAIL_ALERT_ISSUE,
  RAIL_ALERT_LABEL,
  railAlertToIncidentSchema,
  railAlertToWorkOrderSchema,
  type PartItemInput,
  type RailAlert,
  type RailReading,
  type RailUnitStatus,
} from '@apex/shared';
import { useLookups, useRailBoard, useRailJobSuggestion, useRailMutations } from '../../api/resources';
import { ISSUE_OPTIONS, PRIORITY_OPTIONS } from '../shared/options';
import { FormModal } from '../../components/modal';
import { PageHeader } from '../../components/PageHeader';
import { APPS, Ident } from '../../components/status';
import { Badge, Button, EmptyState, ErrorNote, Loading, PriorityBadge } from '../../components/ui';
import { relativeTime, toLocalInput } from '../../lib/format';
import { useSession } from '../../lib/session';
import { PartItemsDraft } from '../shared/PartItemsDraft';

/** 24h return-air temperature sparkline with the setpoint as a reference line. */
function TempSparkline({ history }: { history: RailReading[] }) {
  if (history.length < 2) return null;
  const w = 240;
  const h = 56;
  const temps = history.map((r) => r.returnAirC);
  const setpoint = history.at(-1)!.setpointC;
  const min = Math.min(...temps, setpoint) - 1;
  const max = Math.max(...temps, setpoint) + 1;
  const x = (i: number) => (i / (history.length - 1)) * w;
  const y = (v: number) => h - ((v - min) / (max - min)) * h;
  const d = temps.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const deviating = Math.abs(temps.at(-1)! - setpoint) > 3;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-14 w-full" role="img" aria-label={`Return air over 24 hours, now ${temps.at(-1)}°C, setpoint ${setpoint}°C`}>
      <line x1="0" x2={w} y1={y(setpoint)} y2={y(setpoint)} stroke="var(--color-line-strong)" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
      <path d={d} fill="none" stroke={deviating ? 'var(--color-apex)' : 'var(--color-sky)'} strokeWidth="1.75" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Gauge({ icon, label, value, warn }: { icon: React.ReactNode; label: string; value: string; warn: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <span className={clsx(warn ? 'text-amber' : 'text-faint')}>{icon}</span>
      <div>
        <div className="text-xs text-faint">{label}</div>
        <div className={clsx('tabular text-sm', warn && 'text-amber')}>{value}</div>
      </div>
    </div>
  );
}

export function RailPage() {
  const { data, isPending, error } = useRailBoard();
  const [params] = useSearchParams();
  const focus = params.get('unit');
  const [toShop, setToShop] = useState<RailAlert | null>(null);
  const [toOtr, setToOtr] = useState<{ alert: RailAlert; location: string } | null>(null);
  const Icon = APPS.rail.icon;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        icon={<Icon className="size-5" />}
        title="Apex Rail"
        description={<>Rail reefer monitoring. <Badge tone="amber" className="ml-1">Simulated telemetry</Badge></>}
      />
      {isPending ? (
        <Loading />
      ) : error ? (
        <ErrorNote error={error} />
      ) : !data?.length ? (
        <EmptyState title="No rail units monitored" />
      ) : (
        <div data-tour="rail-board" className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {[...data]
            .sort((a, b) => b.openAlerts.length - a.openAlerts.length)
            .map((s) => (
              <RailUnitCard
                key={s.unit.id}
                s={s}
                highlighted={s.unit.id === focus}
                onToShop={setToShop}
                onToOtr={(alert) => setToOtr({ alert, location: s.latest?.location ?? '' })}
              />
            ))}
        </div>
      )}
      {toShop && <RailToShopModal alert={toShop} onClose={() => setToShop(null)} />}
      {toOtr && <RailToOtrModal alert={toOtr.alert} location={toOtr.location} onClose={() => setToOtr(null)} />}
    </div>
  );
}

function RailUnitCard({
  s,
  highlighted,
  onToShop,
  onToOtr,
}: {
  s: RailUnitStatus;
  highlighted: boolean;
  onToShop: (a: RailAlert) => void;
  onToOtr: (a: RailAlert) => void;
}) {
  const { actor } = useSession();
  const l = useLookups();
  const m = useRailMutations();
  const r = s.latest;
  const critical = s.openAlerts.some((a) => a.severity === 'critical' && a.status === 'open');
  const manage = can(actor.role, 'rail:manage');

  return (
    <article
      className={clsx(
        'flex flex-col rounded-lg border bg-panel',
        critical ? 'border-apex/60' : 'border-line',
        highlighted && 'ring-2 ring-brand',
      )}
    >
      <header className="flex items-start justify-between gap-2 p-4 pb-2">
        <div>
          <Ident className="text-2xl">{s.unit.unitNumber}</Ident>
          <p className="text-xs text-muted">{l.customer(s.unit.customerId)?.name} · {r?.location}</p>
        </div>
        <Badge tone={r?.mode === 'alarm' ? 'red' : r?.mode === 'running' ? 'green' : 'neutral'}>{r?.mode ?? 'no data'}</Badge>
      </header>
      {r && (
        <div className="px-4">
          <div className="flex items-baseline gap-2">
            <span className={clsx('ident text-3xl tabular', Math.abs(r.returnAirC - r.setpointC) > 3 && 'text-apex')}>{r.returnAirC.toFixed(1)}°C</span>
            <span className="text-xs text-muted">setpoint {r.setpointC}°C</span>
          </div>
          <TempSparkline history={s.history} />
          <div className="mt-2 flex gap-6">
            <Gauge icon={<Fuel className="size-4" />} label="Fuel" value={`${r.fuelPct}%`} warn={r.fuelPct < 20} />
            <Gauge icon={<BatteryLow className="size-4" />} label="Battery" value={`${r.batteryV.toFixed(1)} V`} warn={r.batteryV < 11.8} />
            <Gauge icon={<Thermometer className="size-4" />} label="Updated" value={relativeTime(r.at)} warn={false} />
          </div>
        </div>
      )}
      <div className="mt-4 flex flex-1 flex-col gap-2 border-t border-line p-4">
        {s.openAlerts.length === 0 && <p className="text-sm text-muted">No open alerts.</p>}
        {s.openAlerts.map((a) => (
          <div key={a.id} className="rounded-md border border-line bg-raised/40 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <PriorityBadge priority={a.severity} />
              <span className="text-sm font-medium">{RAIL_ALERT_LABEL[a.type]}</span>
              {a.status === 'acknowledged' && <Badge>Ack’d by {a.acknowledgedBy}</Badge>}
            </div>
            <p className="mt-1 text-[13px] text-muted">{a.message}</p>
            {(a.incidentId || a.workOrderId) && (
              <p className="mt-1 flex flex-wrap gap-3 text-xs">
                {a.incidentId && (
                  <Link to={`/otr?incident=${a.incidentId}`} className="text-brand-strong hover:underline">
                    Roadside incident
                  </Link>
                )}
                {a.workOrderId && (
                  <Link to={`/shop/work-orders/${a.workOrderId}`} className="text-brand-strong hover:underline">
                    Shop work order
                  </Link>
                )}
              </p>
            )}
            {manage && (
              <div className="mt-2 flex flex-wrap gap-2">
                {a.status === 'open' && (
                  <Button size="sm" onClick={() => m.updateAlert.mutate({ id: a.id, input: { status: 'acknowledged' } })}>
                    Acknowledge
                  </Button>
                )}
                {!a.incidentId && can(actor.role, 'incident:create') && (
                  <Button size="sm" onClick={() => onToOtr(a)}>
                    Dispatch roadside help
                  </Button>
                )}
                {!a.workOrderId && (
                  <Button size="sm" onClick={() => onToShop(a)}>
                    Schedule shop repair
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => m.updateAlert.mutate({ id: a.id, input: { status: 'resolved' } })}>
                  Resolve
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>
    </article>
  );
}

function RailToShopModal({ alert, onClose }: { alert: RailAlert; onClose: () => void }) {
  const l = useLookups();
  const m = useRailMutations();
  const { data: suggestion, isPending } = useRailJobSuggestion(alert.id);
  const [parts, setParts] = useState<PartItemInput[] | null>(null);
  if (isPending) return null;
  const draft =
    parts ?? (suggestion?.parts ?? []).map((p) => ({ partId: p.partId, description: p.description, quantity: p.quantity, unitPrice: p.unitPrice }));

  return (
    <FormModal
      mode="create"
      entity="work order"
      size="lg"
      title={`Schedule repair for ${l.unitNumber(alert.unitId)}`}
      subtitle={RAIL_ALERT_LABEL[alert.type]}
      submitLabel="Create work order"
      fields={[
        { name: 'complaint', label: 'Job description', type: 'textarea' },
        { name: 'expectedAt', label: 'Railcar expected at shop', type: 'datetime' },
        { name: 'laborHours', label: 'Estimated labour (hours)', type: 'number', step: '0.25' },
      ]}
      initialValues={{
        complaint: `Rail alert — ${RAIL_ALERT_LABEL[alert.type]}: ${alert.message}`,
        expectedAt: toLocalInput(new Date(Date.now() + 24 * 3_600_000).toISOString()),
        laborHours: String(suggestion?.laborHours ?? 1),
      }}
      schema={railAlertToWorkOrderSchema}
      onSubmit={(values) => m.toWorkOrder.mutateAsync({ id: alert.id, input: { ...values, parts: draft } })}
      onClose={onClose}
    >
      <div className="flex flex-col gap-2">
        <h3 className="text-[13px] font-medium text-muted">Part items (suggested by Apex AI — simulated)</h3>
        <PartItemsDraft items={draft} onChange={setParts} parts={l.data?.parts ?? []} />
      </div>
    </FormModal>
  );
}

/** Rail -> OTR: dispatch roadside help to the railcar (e.g. refuel in transit). */
function RailToOtrModal({ alert, location, onClose }: { alert: RailAlert; location: string; onClose: () => void }) {
  const l = useLookups();
  const m = useRailMutations();
  const unitNumber = l.unitNumber(alert.unitId);
  return (
    <FormModal
      mode="create"
      entity="incident"
      title={`Dispatch roadside help to ${unitNumber}`}
      subtitle={`${RAIL_ALERT_LABEL[alert.type]} · creates a linked Apex OTR incident`}
      submitLabel="Log incident"
      fields={[
        { name: 'priority', label: 'Priority', type: 'select', options: PRIORITY_OPTIONS },
        { name: 'issueType', label: 'Issue', type: 'select', options: ISSUE_OPTIONS },
        { name: 'driverName', label: 'On-site contact', placeholder: 'Rail crew or terminal contact' },
        { name: 'driverPhone', label: 'Contact phone', type: 'tel' },
        { name: 'location', label: 'Railcar location', full: true },
        { name: 'description', label: 'What is needed?', type: 'textarea' },
      ]}
      initialValues={{
        priority: alert.severity,
        issueType: RAIL_ALERT_ISSUE[alert.type],
        driverName: '',
        driverPhone: '',
        location,
        description: `${RAIL_ALERT_LABEL[alert.type]} on ${unitNumber}: ${alert.message}`.slice(0, 1000),
      }}
      schema={railAlertToIncidentSchema}
      onSubmit={(values) => m.toIncident.mutateAsync({ id: alert.id, input: values })}
      onClose={onClose}
    />
  );
}
