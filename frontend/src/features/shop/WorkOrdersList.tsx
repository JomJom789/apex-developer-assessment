import { Plus } from 'lucide-react';
import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { can, canDeleteWorkOrder, type WorkOrder } from '@apex/shared';
import { useLookups, workOrdersApi } from '../../api/resources';
import { DataView, RowActions, useListState } from '../../components/data';
import { ConfirmModal } from '../../components/modal';
import { Button } from '../../components/ui';
import { useDialog } from '../../lib/useDialog';
import { useSession } from '../../lib/session';
import { useRealtime, lockKey } from '../../realtime/RealtimeProvider';
import { PRIORITY_OPTIONS, WO_SOURCE_OPTIONS, WO_STATUS_OPTIONS } from '../shared/options';
import { WorkOrderCard, WorkOrderDetailsModal, workOrderColumns } from './WorkOrderCells';
import { CreateWorkOrderModal, EditWorkOrderModal } from './workOrderForms';

export function WorkOrdersList() {
  const { actor, clientId } = useSession();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const l = useLookups();
  const { locks } = useRealtime();
  const list = useListState({ storageKey: 'work-orders', defaultSort: 'createdAt', filterKeys: ['status', 'priority', 'source'] });
  const query = workOrdersApi.useList(list.apiParams);
  const remove = workOrdersApi.useRemove();
  const dlg = useDialog<'create' | 'view' | 'edit' | 'delete', WorkOrder>();

  // Deep link from the command palette: /shop?new=1
  useEffect(() => {
    if (params.get('new') === '1') {
      dlg.open('create');
      params.delete('new');
      setParams(params, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showCost = can(actor.role, 'workorder:view_costing');
  const detailsHolder = (w: WorkOrder) => {
    const lock = locks.get(lockKey({ resource: 'work_order', entityId: w.id, scope: 'details' }));
    return lock && lock.clientId !== clientId ? `${lock.userName} is editing the details` : false;
  };

  const actions = (w: WorkOrder) => (
    <RowActions
      onView={() => dlg.open('view', w)}
      onEdit={can(actor.role, 'workorder:update') ? () => dlg.open('edit', w) : undefined}
      // Work order cells already show the badges; RowActions only enforces the lock here.
      lock={{ resource: 'work_order', id: w.id, badge: false }}
      editDisabled={w.status === 'invoiced' ? 'Invoiced work orders are locked' : detailsHolder(w)}
      onDelete={can(actor.role, 'workorder:delete') ? () => dlg.open('delete', w) : undefined}
      deleteDisabled={!canDeleteWorkOrder(w.status) ? 'Invoiced work orders cannot be deleted' : detailsHolder(w)}
    />
  );

  return (
    <>
      <DataView
        list={list}
        query={query}
        getId={(w) => w.id}
        columns={workOrderColumns(l, showCost)}
        renderCard={(w) => <WorkOrderCard wo={w} actions={actions(w)} onOpen={() => navigate(`/shop/work-orders/${w.id}`)} />}
        rowActions={actions}
        onRowClick={(w) => navigate(`/shop/work-orders/${w.id}`)}
        searchPlaceholder="Search number, job, technician…"
        filters={[
          { key: 'status', label: 'Status', options: WO_STATUS_OPTIONS },
          { key: 'priority', label: 'Priority', options: PRIORITY_OPTIONS },
          { key: 'source', label: 'Source', options: WO_SOURCE_OPTIONS },
        ]}
        sortOptions={[
          { value: 'createdAt', label: 'Created' },
          { value: 'updatedAt', label: 'Last updated' },
          { value: 'priority', label: 'Priority' },
          { value: 'number', label: 'Number' },
          { value: 'status', label: 'Status' },
          { value: 'expectedAt', label: 'Expected arrival' },
        ]}
        toolbarActions={
          can(actor.role, 'workorder:create') && (
            <Button variant="primary" size="sm" icon={<Plus className="size-4" />} onClick={() => dlg.open('create')}>
              <span className="hidden sm:inline">Add work order</span>
              <span className="sm:hidden">Add</span>
            </Button>
          )
        }
        empty={{ title: 'No work orders yet', body: 'Walk-ins and OTR / Rail hand-offs will appear here.' }}
      />

      {dlg.is('create') && <CreateWorkOrderModal onClose={dlg.close} onCreated={(wo) => navigate(`/shop/work-orders/${wo.id}`)} />}
      {dlg.is('view') && dlg.item && (
        <WorkOrderDetailsModal wo={dlg.item} onClose={dlg.close} onEdit={detailsHolder(dlg.item) ? undefined : () => dlg.open('edit', dlg.item!)} />
      )}
      {dlg.is('edit') && dlg.item && <EditWorkOrderModal workOrder={dlg.item} onClose={dlg.close} />}
      {dlg.is('delete') && dlg.item && (
        <ConfirmModal
          title={`Delete ${dlg.item.number}?`}
          message={
            <>
              The work order and its {dlg.item.parts.length} part item(s) will be removed and the parts returned to stock.
              {dlg.item.incidentId && ' The linked roadside incident goes back to the OTR queue.'} This can't be undone.
            </>
          }
          confirmLabel="Delete work order"
          onConfirm={() => remove.mutateAsync(dlg.item!.id)}
          onClose={dlg.close}
        />
      )}
    </>
  );
}
