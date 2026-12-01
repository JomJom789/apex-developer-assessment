import { ArrowRightLeft, MapPin, Pencil, Phone, Star, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  can,
  canConvertIncident,
  INCIDENT_STATUS_LABEL,
  INCIDENT_TRANSITIONS,
  ISSUE_TYPE_LABEL,
  type Incident,
  type IncidentStatus,
} from '@apex/shared';
import { useIncident, useIncidentMutations, useLookups } from '../../api/resources';
import { ConfirmModal } from '../../components/modal';
import { Ident, IncidentStatusBadge } from '../../components/status';
import { Button, Drawer, ErrorNote, Field, Input, Loading, PriorityBadge, Select, Textarea } from '../../components/ui';
import { formatDateTime, formatTime, fromLocalInput, relativeTime, toLocalInput } from '../../lib/format';
import { useSession } from '../../lib/session';
import { ConvertIncidentModal, IncidentFormModal } from './incidentForms';
import { EntityLockBadges } from '../../realtime/LockBadge';
import { useLockedByOther } from '../../realtime/useWorkOrderLock';

const NEXT_LABEL: Partial<Record<IncidentStatus, string>> = {
  dispatched: 'Dispatch',
  en_route: 'Provider en route',
  on_site: 'Provider on site',
  resolved: 'Resolve roadside',
  cancelled: 'Cancel call',
};

export function IncidentDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, isPending, error } = useIncident(id);
  return (
    <Drawer onClose={onClose} label="Incident">
      {isPending ? <Loading /> : error || !data ? <div className="p-5"><ErrorNote error={error ?? new Error('Incident not found')} /></div> : <Body incident={data.incident} events={data.events} onClose={onClose} />}
    </Drawer>
  );
}

function Body({ incident: i, events, onClose }: { incident: Incident; events: { id: string; message: string; actor: string; at: string }[]; onClose: () => void }) {
  const { actor } = useSession();
  const l = useLookups();
  const m = useIncidentMutations();
  const [providerId, setProviderId] = useState(i.providerId ?? '');
  const [eta, setEta] = useState(toLocalInput(i.etaAt));
  const [note, setNote] = useState('');
  const [dialog, setDialog] = useState<'edit' | 'delete' | 'convert' | null>(null);
  const active = ['new', 'dispatched', 'en_route', 'on_site'].includes(i.status);
  // While someone else edits this incident it is locked: no changes from here either.
  const lockedBy = useLockedByOther('incident', i.id);
  const canUpdate = can(actor.role, 'incident:update') && !lockedBy;
  const unit = l.unit(i.unitId);

  // Providers that do this kind of repair first, best rated first.
  const providers = [...(l.data?.providers ?? [])].sort(
    (a, b) => Number(b.services.includes(i.issueType)) - Number(a.services.includes(i.issueType)) || b.rating - a.rating,
  );
  const provider = l.provider(i.providerId);
  const assignmentChanged = providerId !== (i.providerId ?? '') || eta !== toLocalInput(i.etaAt);

  const update = (input: Parameters<typeof m.update.mutate>[0]['input']) => m.update.mutate({ id: i.id, input });
  const overdue = i.etaAt && Date.parse(i.etaAt) < Date.now() && ['dispatched', 'en_route'].includes(i.status);

  return (
    <div className="flex flex-col">
      <header className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line bg-panel px-5 py-4">
        <div>
          <div className="flex items-baseline gap-2">
            <Ident className="text-2xl">{i.number}</Ident>
            {unit && <Link to={`/units/${unit.id}`} className="ident text-lg text-muted hover:text-fg">{unit.unitNumber}</Link>}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <IncidentStatusBadge status={i.status} />
            <PriorityBadge priority={i.priority} />
            <EntityLockBadges resource="incident" id={i.id} compact={false} />
          </div>
        </div>
        <div className="flex items-center gap-1">
          {active && canUpdate && (
            <button onClick={() => setDialog('edit')} className="rounded p-2 text-muted hover:bg-raised hover:text-fg" aria-label="Edit incident">
              <Pencil className="size-4" />
            </button>
          )}
          {can(actor.role, 'incident:delete') && !i.workOrderId && !lockedBy && (
            <button onClick={() => setDialog('delete')} className="rounded p-2 text-muted hover:bg-raised hover:text-apex" aria-label="Delete incident">
              <Trash2 className="size-4" />
            </button>
          )}
          <button onClick={onClose} className="rounded p-2 text-muted hover:bg-raised hover:text-fg" aria-label="Close">
            <X className="size-4" />
          </button>
        </div>
      </header>

      <div className="flex flex-col gap-6 p-5">
        {lockedBy && (
          <p role="status" className="rounded-lg border border-amber/40 bg-amber-soft px-4 py-3 text-sm text-amber">
            {lockedBy.userName} is editing this incident. It is locked until they save, then you can make changes again.
          </p>
        )}
        <section className="flex flex-col gap-2 text-sm">
          <p className="text-[15px] leading-relaxed">{i.description}</p>
          <p className="flex items-center gap-2 text-muted"><MapPin className="size-4 shrink-0" aria-hidden />{i.location}</p>
          <p className="flex items-center gap-2 text-muted">
            <Phone className="size-4 shrink-0" aria-hidden />
            {i.driverName} · <a className="text-brand-strong hover:underline" href={`tel:${i.driverPhone}`}>{i.driverPhone}</a>
          </p>
          <p className="text-xs text-faint">
            {ISSUE_TYPE_LABEL[i.issueType]} · {l.customer(i.customerId)?.name} · logged {relativeTime(i.createdAt)} by {i.createdBy}
          </p>
        </section>

        {i.railAlertId && (
          <Link to={`/rail?unit=${i.unitId}`} className="rounded-md border border-brand/30 bg-brand-soft px-4 py-3 text-sm text-brand-strong hover:underline">
            Raised from an Apex Rail telemetry alert — view the railcar
          </Link>
        )}

        {i.workOrderId && (
          <Link to={`/shop/work-orders/${i.workOrderId}`} className="rounded-md border border-green/40 bg-green-soft px-4 py-3 text-sm text-green hover:underline">
            Sent to Apex Shop — open the work order
          </Link>
        )}

        {/* Dispatch */}
        {active && canUpdate && (
          <section className="flex flex-col gap-3 rounded-lg border border-line p-4">
            <h3 className="text-sm font-semibold">Service provider</h3>
            <Field label="Provider">
              {(fid) => (
                <Select id={fid} value={providerId} onChange={(e) => setProviderId(e.target.value)}>
                  <option value="">Not assigned</option>
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {p.city}, {p.region} · ★{p.rating} · ~{p.avgResponseMins} min{p.services.includes(i.issueType) ? '' : ' (not a match)'}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Provider ETA">{(fid) => <Input id={fid} type="datetime-local" value={eta} onChange={(e) => setEta(e.target.value)} />}</Field>
            {provider && (
              <p className="flex items-center gap-1.5 text-xs text-muted">
                <Star className="size-3.5" aria-hidden /> {provider.name}: <a className="text-brand-strong hover:underline" href={`tel:${provider.phone}`}>{provider.phone}</a>
                {i.etaAt && <span className={overdue ? 'text-apex' : undefined}> · ETA {formatTime(i.etaAt)}{overdue ? ' (overdue)' : ''}</span>}
              </p>
            )}
            {assignmentChanged && (
              <div className="flex gap-2">
                <Button size="sm" variant="primary" loading={m.update.isPending} onClick={() => update({ providerId: providerId || null, etaAt: fromLocalInput(eta) })}>
                  Save assignment
                </Button>
                {i.status === 'new' && providerId && (
                  <Button size="sm" onClick={() => update({ providerId, etaAt: fromLocalInput(eta), status: 'dispatched' })}>
                    Save &amp; dispatch
                  </Button>
                )}
              </div>
            )}
          </section>
        )}

        {/* Workflow */}
        {active && canUpdate && (
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">Next step</h3>
            <div className="flex flex-wrap gap-2">
              {INCIDENT_TRANSITIONS[i.status].map((s) => (
                <Button
                  key={s}
                  size="sm"
                  variant={s === 'cancelled' ? 'ghost' : 'secondary'}
                  onClick={() => update({ status: s })}
                  disabled={s === 'dispatched' && !i.providerId}
                  title={s === 'dispatched' && !i.providerId ? 'Assign a provider first' : undefined}
                >
                  {NEXT_LABEL[s] ?? INCIDENT_STATUS_LABEL[s]}
                </Button>
              ))}
              {canConvertIncident(i.status) && can(actor.role, 'incident:convert') && (
                <Button size="sm" variant="primary" icon={<ArrowRightLeft className="size-4" />} onClick={() => setDialog('convert')}>
                  Send to shop
                </Button>
              )}
            </div>
            <ErrorNote error={m.update.error} />
          </section>
        )}

        {/* Log */}
        <section className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold">Call log</h3>
          {active && canUpdate && (
            <form
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (note.trim()) m.update.mutate({ id: i.id, input: { note: note.trim() } }, { onSuccess: () => setNote('') });
              }}
            >
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note (call with driver, provider update…)" className="min-h-16" maxLength={1000} aria-label="Note" />
              <Button size="sm" type="submit" className="self-end" disabled={!note.trim()}>
                Add note
              </Button>
            </form>
          )}
          <ol className="relative flex flex-col gap-4 border-l border-line pl-4">
            {[...events].reverse().map((e) => (
              <li key={e.id} className="relative text-sm">
                <span className="absolute top-1.5 -left-[21px] size-2 rounded-full bg-line-strong ring-4 ring-panel" aria-hidden />
                <p>{e.message}</p>
                <p className="text-xs text-faint">{e.actor} · {formatDateTime(e.at)}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>

      {dialog === 'edit' && <IncidentFormModal incident={i} onClose={() => setDialog(null)} />}
      {dialog === 'convert' && <ConvertIncidentModal incident={i} onClose={() => setDialog(null)} />}
      {dialog === 'delete' && (
        <ConfirmModal
          title={`Delete ${i.number}?`}
          message="The incident and its call log will be permanently removed. To keep a record, cancel the call instead."
          confirmLabel="Delete incident"
          onConfirm={async () => {
            await m.remove.mutateAsync(i.id);
            onClose();
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
