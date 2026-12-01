import clsx from 'clsx';
import { ArrowLeft, Check, Lock, LogIn, PackagePlus, Pencil, Trash2, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  can,
  computeTotals,
  isWorkOrderEditable,
  lineTotal,
  WORK_ORDER_SOURCE_LABEL,
  WORK_ORDER_STATUS_LABEL,
  WORK_ORDER_TRANSITIONS,
  type WorkOrder,
  type WorkOrderPart,
  type WorkOrderStatus,
} from '@apex/shared';
import { useActivity, useLookups, usePartItemMutations, useReference, workOrdersApi } from '../../api/resources';
import { ConfirmModal } from '../../components/modal';
import { Ident, WorkOrderStatusBadge } from '../../components/status';
import { useToast } from '../../components/Toast';
import { Button, EmptyState, ErrorNote, Input, Loading, Panel, PriorityBadge } from '../../components/ui';
import { formatDateTime, formatMoney, relativeTime } from '../../lib/format';
import { useSession } from '../../lib/session';
import { LockBadge } from '../../realtime/LockBadge';
import { useWorkOrderLock, type WorkOrderLock } from '../../realtime/useWorkOrderLock';
import { PartPicker } from '../shared/PartPicker';
import { EditWorkOrderModal } from './workOrderForms';

const ACTION_LABEL: Partial<Record<WorkOrderStatus, string>> = {
  in_progress: 'Start work',
  waiting_parts: 'Waiting on parts',
  completed: 'Mark completed',
  invoiced: 'Mark invoiced',
};

/**
 * Collaborative work order screen.
 * Details and part items are two independently locked sections: one person can
 * edit details while another adds/removes parts. Locks show as live badges.
 */
export function WorkOrderPage() {
  const { id = '' } = useParams();
  const { data: wo, isPending, error } = workOrdersApi.useOne(id);
  const details = useWorkOrderLock(id, 'details');
  const parts = useWorkOrderLock(id, 'parts');

  if (isPending) return <Loading label="Loading work order" />;
  if (error || !wo) {
    return (
      <EmptyState title="Work order not found" action={<Link className="text-brand-strong hover:underline" to="/shop">Back to Apex Shop</Link>}>
        It may have been deleted by someone else.
      </EmptyState>
    );
  }
  return <WorkOrderView wo={wo} details={details} parts={parts} />;
}

function WorkOrderView({ wo, details, parts }: { wo: WorkOrder; details: WorkOrderLock; parts: WorkOrderLock }) {
  const { actor } = useSession();
  const l = useLookups();
  const [editing, setEditing] = useState(false);
  const update = workOrdersApi.useUpdate();
  const editable = isWorkOrderEditable(wo.status);
  const canCost = can(actor.role, 'workorder:view_costing');
  const unit = l.unit(wo.unitId);
  const t = computeTotals(wo);
  const othersEditing = [details.heldByOther, parts.heldByOther].filter(Boolean);

  const transition = (status: WorkOrderStatus) => update.mutate({ id: wo.id, input: { status } });

  return (
    <div className="flex flex-col gap-5">
      <Link to="/shop" className="inline-flex w-fit items-center gap-1.5 text-sm text-muted hover:text-fg">
        <ArrowLeft className="size-4" /> Work orders
      </Link>

      {/* Header */}
      <header className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <Ident className="text-4xl">{wo.number}</Ident>
            {unit && (
              <Link to={`/units/${unit.id}`} className="ident text-2xl text-muted hover:text-fg">
                {unit.unitNumber}
              </Link>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <WorkOrderStatusBadge status={wo.status} />
            <PriorityBadge priority={wo.priority} />
            <span className="text-sm text-muted">
              {l.customer(wo.customerId)?.name} · {WORK_ORDER_SOURCE_LABEL[wo.source]}
              {wo.incidentId && (
                <>
                  {' '}·{' '}
                  <Link to={`/otr?incident=${wo.incidentId}`} className="text-brand-strong hover:underline">
                    roadside incident
                  </Link>
                </>
              )}
            </span>
          </div>
          {othersEditing.length > 0 && (
            <p className="flex items-center gap-2 text-sm text-amber">
              <Users className="size-4" aria-hidden /> Someone else is working on this work order — changes appear live.
            </p>
          )}
        </div>

        {/* Workflow actions */}
        <div data-tour="wo-actions" className="flex flex-wrap gap-2">
          {!wo.checkedInAt && editable && (
            <Button
              icon={<LogIn className="size-4" />}
              onClick={() => update.mutate({ id: wo.id, input: { checkIn: true } })}
              disabled={!!details.heldByOther}
              title={details.heldByOther ? `${details.heldByOther.userName} is editing the details` : undefined}
            >
              Check in unit
            </Button>
          )}
          {WORK_ORDER_TRANSITIONS[wo.status]
            .filter((s) => s !== 'invoiced' || can(actor.role, 'workorder:invoice'))
            .map((s) => (
              <Button
                key={s}
                variant={s === 'completed' || s === 'invoiced' ? 'primary' : 'secondary'}
                onClick={() => transition(s)}
                loading={update.isPending && update.variables?.input.status === s}
                disabled={!!details.heldByOther}
                title={details.heldByOther ? `${details.heldByOther.userName} is editing the details` : undefined}
              >
                {ACTION_LABEL[s] ?? WORK_ORDER_STATUS_LABEL[s]}
              </Button>
            ))}
        </div>
      </header>
      <ErrorNote error={update.error} />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="flex flex-col gap-5 xl:col-span-2">
          {/* ---------- Details (lock scope: details) ---------- */}
          <Panel
            tour="wo-details"
            title="Work order details"
            actions={
              <>
                {details.lock && <LockBadge lock={details.lock} />}
                {editable && can(actor.role, 'workorder:update') && (
                  <Button
                    size="sm"
                    icon={details.heldByOther ? <Lock className="size-3.5" /> : <Pencil className="size-3.5" />}
                    disabled={!!details.heldByOther || !details.available}
                    onClick={() => setEditing(true)}
                    title={details.heldByOther ? `Locked — ${details.heldByOther.userName} is editing` : undefined}
                  >
                    Edit details
                  </Button>
                )}
              </>
            }
            bodyClassName="p-4"
          >
            <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <dt className="text-xs text-faint">Job description</dt>
                <dd className="mt-1 text-[15px] leading-relaxed">{wo.complaint}</dd>
              </div>
              <Item label="Technician" value={wo.technician ?? 'Unassigned'} />
              <Item label="Bay" value={wo.bay ?? 'Not assigned'} />
              <Item label="Labour" value={`${wo.laborHours} h${canCost ? ` @ ${formatMoney(wo.laborRate)}/h` : ''}`} />
              <Item label="Expected arrival" value={formatDateTime(wo.expectedAt)} />
              <Item label="Checked in" value={wo.checkedInAt ? formatDateTime(wo.checkedInAt) : 'Not yet'} />
              <Item label="Created" value={`${formatDateTime(wo.createdAt)} by ${wo.createdBy}`} />
            </dl>
          </Panel>

          {/* ---------- Part items (lock scope: parts) ---------- */}
          <PartItemsPanel wo={wo} lock={parts} editable={editable} canCost={canCost} />
        </div>

        <div className="flex flex-col gap-5">
          {canCost && (
            <Panel title="Totals" bodyClassName="p-4">
              <dl className="flex flex-col gap-2 text-sm">
                <Row label={`Labour (${wo.laborHours} h)`} value={formatMoney(t.labor)} />
                <Row label={`Parts (${wo.parts.length})`} value={formatMoney(t.parts)} />
                <Row label="Subtotal" value={formatMoney(t.subtotal)} />
                <Row label="HST 13%" value={formatMoney(t.tax)} />
                <div className="mt-1 flex items-baseline justify-between border-t border-line pt-3">
                  <dt className="font-medium">Total</dt>
                  <dd className="ident text-2xl tabular">{formatMoney(t.total)}</dd>
                </div>
              </dl>
            </Panel>
          )}
          <UnitActivity unitId={wo.unitId} />
        </div>
      </div>

      {editing && <EditWorkOrderModal workOrder={wo} onClose={() => setEditing(false)} />}
    </div>
  );
}

function PartItemsPanel({ wo, lock, editable, canCost }: { wo: WorkOrder; lock: WorkOrderLock; editable: boolean; canCost: boolean }) {
  const { actor } = useSession();
  const toast = useToast();
  const { data: ref } = useReference();
  const m = usePartItemMutations(wo.id);
  const [confirm, setConfirm] = useState<WorkOrderPart | null>(null);
  const editingParts = lock.mine;

  const start = async () => {
    const r = await lock.acquire();
    if (!r.ok) toast({ tone: 'error', message: r.heldBy ? `${r.heldBy.userName} is already editing part items` : 'Real-time connection unavailable — try again' });
  };

  return (
    <Panel
      tour="wo-parts"
      title={`Part items (${wo.parts.length})`}
      actions={
        <>
          {lock.lock && <LockBadge lock={lock.lock} />}
          {editable && can(actor.role, 'workorder:update') &&
            (editingParts ? (
              <Button size="sm" variant="primary" icon={<Check className="size-3.5" />} onClick={lock.release}>
                Done
              </Button>
            ) : (
              <Button
                size="sm"
                icon={lock.heldByOther ? <Lock className="size-3.5" /> : <PackagePlus className="size-3.5" />}
                disabled={!!lock.heldByOther || !lock.available}
                onClick={start}
                title={lock.heldByOther ? `Locked — ${lock.heldByOther.userName} is editing part items` : undefined}
              >
                Edit part items
              </Button>
            ))}
        </>
      }
    >
      {editingParts && (
        <div className="border-b border-line bg-brand-soft/60 p-4">
          <PartPicker
            parts={ref?.parts ?? []}
            icon={<PackagePlus className="size-4" />}
            placeholder="Add a part — search number or description…"
            onPick={(p) => m.add.mutate({ partId: p.id, description: p.description, quantity: 1, unitPrice: p.unitPrice })}
            disabled={m.add.isPending}
          />
          <p className="mt-2 text-xs text-muted">Changes save immediately (quantity and price save when you leave the field). Details stay editable by others while you work here.</p>
          <ErrorNote error={m.add.error ?? m.update.error} />
        </div>
      )}

      {wo.parts.length === 0 ? (
        <EmptyState title="No part items yet">{editable ? 'Use “Edit part items” to add parts from inventory.' : undefined}</EmptyState>
      ) : (
        <ul className="divide-y divide-line">
          {wo.parts.map((p) => {
            const part = ref?.parts.find((x) => x.id === p.partId);
            return (
              <li key={p.id} className={clsx('flex flex-wrap items-center gap-3 px-4 py-3', editingParts && 'bg-raised/30')}>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <Ident className="text-base">{p.partNumber ?? 'Non-stock'}</Ident>
                    {part && part.onHand <= part.reorderPoint && <span className="text-xs text-amber">{part.onHand} left</span>}
                  </div>
                  <div className="truncate text-[13px] text-muted">{p.description}</div>
                  <div className="text-xs text-faint">
                    Added by {p.addedBy} · {relativeTime(p.createdAt)}
                  </div>
                </div>
                {editingParts ? (
                  <div className="flex items-center gap-2">
                    <NumberEditor
                      label={`Quantity of ${p.description}`}
                      prefix="×"
                      value={p.quantity}
                      min={1}
                      step="1"
                      onSave={(quantity) => m.update.mutate({ itemId: p.id, input: { quantity } })}
                    />
                    {canCost && (
                      <NumberEditor
                        label={`Unit price of ${p.description}`}
                        prefix="$"
                        value={p.unitPrice}
                        min={0}
                        step="0.01"
                        onSave={(unitPrice) => m.update.mutate({ itemId: p.id, input: { unitPrice } })}
                      />
                    )}
                  </div>
                ) : (
                  <span className="text-sm tabular text-muted">
                    × {p.quantity}
                    {canCost && <span className="text-faint"> @ {formatMoney(p.unitPrice)}</span>}
                  </span>
                )}
                {canCost && <span className="w-24 text-right text-sm tabular">{formatMoney(lineTotal(p))}</span>}
                {editingParts && (
                  <button onClick={() => setConfirm(p)} className="rounded p-1.5 text-muted hover:bg-raised hover:text-apex" aria-label={`Remove ${p.description}`}>
                    <Trash2 className="size-4" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {confirm && (
        <ConfirmModal
          title={`Remove ${confirm.partNumber ?? confirm.description}?`}
          message={`× ${confirm.quantity} will be returned to inventory.`}
          confirmLabel="Remove part"
          onConfirm={() => m.remove.mutateAsync(confirm.id)}
          onClose={() => setConfirm(null)}
        />
      )}
    </Panel>
  );
}

/**
 * Inline number cell (quantity or unit price) that saves on blur / Enter,
 * only when the value changed and is valid. Invalid input reverts.
 */
function NumberEditor({
  value,
  onSave,
  label,
  prefix,
  min,
  step,
}: {
  value: number;
  onSave: (n: number) => void;
  label: string;
  prefix: string;
  min: number;
  step: string;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]); // pick up live changes from other users
  const commit = () => {
    const n = Number(text);
    if (text.trim() === '' || !Number.isFinite(n) || n < min || (min > 0 && n <= 0)) return setText(String(value));
    if (n !== value) onSave(n);
  };
  return (
    <label className="flex items-center gap-1 text-sm text-faint">
      <span aria-hidden>{prefix}</span>
      <Input
        type="number"
        min={min}
        step={step}
        aria-label={label}
        className="h-8 w-24"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
      />
    </label>
  );
}

function UnitActivity({ unitId }: { unitId: string }) {
  const { data = [] } = useActivity(unitId);
  return (
    <Panel title="Unit activity" actions={<Link to={`/units/${unitId}`} className="text-xs text-brand-strong hover:underline">Full timeline</Link>}>
      <ol className="flex flex-col gap-3 p-4">
        {data.slice(0, 8).map((a) => (
          <li key={a.id} className="text-sm">
            <p>{a.message}</p>
            <p className="text-xs text-faint">
              {a.actor} · {relativeTime(a.at)}
            </p>
          </li>
        ))}
        {data.length === 0 && <li className="text-sm text-muted">No activity yet.</li>}
      </ol>
    </Panel>
  );
}

const Item = ({ label, value }: { label: string; value: React.ReactNode }) => (
  <div>
    <dt className="text-xs text-faint">{label}</dt>
    <dd className="mt-0.5 text-sm">{value}</dd>
  </div>
);
const Row = ({ label, value }: { label: string; value: string }) => (
  <div className="flex justify-between">
    <dt className="text-muted">{label}</dt>
    <dd className="tabular">{value}</dd>
  </div>
);

