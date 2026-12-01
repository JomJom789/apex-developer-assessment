import { Link } from 'react-router-dom';
import { can, computeTotals, WORK_ORDER_SOURCE_LABEL, type WorkOrder } from '@apex/shared';
import { useLookups } from '../../api/resources';
import { Card, RowActions, type Column } from '../../components/data';
import { DetailsModal } from '../../components/modal';
import { Ident, WorkOrderStatusBadge, WO_STATUS_TONE } from '../../components/status';
import { Button, PriorityBadge } from '../../components/ui';
import { formatDateTime, formatMoney, relativeTime } from '../../lib/format';
import { useSession } from '../../lib/session';
import { WorkOrderLockBadges } from '../../realtime/LockBadge';

type Lookups = ReturnType<typeof useLookups>;

export function workOrderColumns(l: Lookups, showCost: boolean): Column<WorkOrder>[] {
  const cols: Column<WorkOrder>[] = [
    {
      key: 'number',
      header: 'Work order',
      sortKey: 'number',
      render: (w) => (
        <div className="flex flex-col gap-1">
          <span className="flex items-baseline gap-2">
            <Ident>{w.number}</Ident>
            <span className="ident text-[15px] text-muted">{l.unitNumber(w.unitId)}</span>
          </span>
          <WorkOrderLockBadges workOrderId={w.id} />
        </div>
      ),
    },
    {
      key: 'complaint',
      header: 'Job',
      hideBelow: 'md',
      render: (w) => (
        <div className="max-w-sm">
          <p className="line-clamp-2 text-[13px]">{w.complaint}</p>
          <p className="text-xs text-faint">{l.customer(w.customerId)?.name} · {WORK_ORDER_SOURCE_LABEL[w.source]}</p>
        </div>
      ),
    },
    { key: 'status', header: 'Status', sortKey: 'status', render: (w) => <WorkOrderStatusBadge status={w.status} /> },
    { key: 'priority', header: 'Priority', sortKey: 'priority', render: (w) => <PriorityBadge priority={w.priority} /> },
    { key: 'tech', header: 'Technician', hideBelow: 'lg', render: (w) => w.technician ?? <span className="text-faint">Unassigned</span> },
    { key: 'created', header: 'Created', sortKey: 'createdAt', hideBelow: 'lg', render: (w) => <span className="text-[13px] text-muted">{relativeTime(w.createdAt)}</span> },
  ];
  if (showCost) {
    cols.push({ key: 'total', header: 'Total', align: 'right', hideBelow: 'md', render: (w) => <span className="tabular">{formatMoney(computeTotals(w).total)}</span> });
  }
  return cols;
}

export function WorkOrderCard({ wo, actions, onOpen }: { wo: WorkOrder; actions: React.ReactNode; onOpen: () => void }) {
  const l = useLookups();
  const { actor } = useSession();
  return (
    <Card
      onClick={onOpen}
      accent={wo.priority === 'critical' ? 'red' : WO_STATUS_TONE[wo.status] === 'neutral' ? 'none' : (WO_STATUS_TONE[wo.status] as 'red' | 'amber' | 'green' | 'sky')}
      title={
        <span className="flex items-baseline gap-2">
          <Ident className="text-xl">{wo.number}</Ident>
          <span className="ident text-base text-muted">{l.unitNumber(wo.unitId)}</span>
        </span>
      }
      subtitle={l.customer(wo.customerId)?.name}
      badges={
        <>
          <WorkOrderStatusBadge status={wo.status} />
          <PriorityBadge priority={wo.priority} />
        </>
      }
      meta={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>
            {wo.technician ?? 'Unassigned'} · {wo.parts.length} part item{wo.parts.length === 1 ? '' : 's'}
          </span>
          {can(actor.role, 'workorder:view_costing') && <span className="tabular text-fg">{formatMoney(computeTotals(wo).total)}</span>}
        </div>
      }
      actions={actions}
    >
      <p className="line-clamp-2 text-muted">{wo.complaint}</p>
      <div className="mt-2">
        <WorkOrderLockBadges workOrderId={wo.id} />
      </div>
    </Card>
  );
}

export function WorkOrderDetailsModal({ wo, onClose, onEdit }: { wo: WorkOrder; onClose: () => void; onEdit?: () => void }) {
  const l = useLookups();
  const { actor } = useSession();
  const t = computeTotals(wo);
  const showCost = can(actor.role, 'workorder:view_costing');
  return (
    <DetailsModal
      title={<Ident className="text-2xl">{wo.number}</Ident>}
      subtitle={`${l.unitNumber(wo.unitId)} · ${l.customer(wo.customerId)?.name ?? ''}`}
      headerExtra={
        <div className="flex flex-wrap gap-1.5">
          <WorkOrderStatusBadge status={wo.status} />
          <PriorityBadge priority={wo.priority} />
          <WorkOrderLockBadges workOrderId={wo.id} />
        </div>
      }
      onClose={onClose}
      sections={[
        {
          title: 'Details',
          items: [
            { label: 'Job description', value: wo.complaint, full: true },
            { label: 'Technician', value: wo.technician ?? 'Unassigned' },
            { label: 'Bay', value: wo.bay ?? '—' },
            { label: 'Source', value: WORK_ORDER_SOURCE_LABEL[wo.source] },
            { label: 'Created', value: `${formatDateTime(wo.createdAt)} by ${wo.createdBy}` },
            { label: 'Expected arrival', value: formatDateTime(wo.expectedAt) },
            { label: 'Checked in', value: formatDateTime(wo.checkedInAt) },
          ],
        },
        {
          title: `Part items (${wo.parts.length})`,
          items: wo.parts.length
            ? wo.parts.map((p) => ({
                label: `${p.partNumber ?? 'Non-stock'} · added by ${p.addedBy}`,
                value: `${p.description} × ${p.quantity}${showCost ? ` — ${formatMoney(p.quantity * p.unitPrice)}` : ''}`,
                full: true,
              }))
            : [{ label: 'None yet', value: 'No parts recorded', full: true }],
        },
        ...(showCost
          ? [
              {
                title: 'Totals',
                items: [
                  { label: `Labour (${wo.laborHours} h @ ${formatMoney(wo.laborRate)})`, value: formatMoney(t.labor) },
                  { label: 'Parts', value: formatMoney(t.parts) },
                  { label: 'Tax (HST 13%)', value: formatMoney(t.tax) },
                  { label: 'Total', value: <strong>{formatMoney(t.total)}</strong> },
                ],
              },
            ]
          : []),
      ]}
      footer={
        <>
          {onEdit && (
            <Button variant="ghost" onClick={onEdit}>
              Edit details
            </Button>
          )}
          <Link to={`/shop/work-orders/${wo.id}`} onClick={onClose}>
            <Button variant="primary">Open work order</Button>
          </Link>
        </>
      }
    />
  );
}

export { RowActions };
