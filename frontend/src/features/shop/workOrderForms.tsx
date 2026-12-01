import { useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import {
  can,
  createWorkOrderSchema,
  WORK_ORDER_STATUS_LABEL,
  WORK_ORDER_TRANSITIONS,
  type PartItemInput,
  type UpdateWorkOrderInput,
  type WorkOrder,
} from '@apex/shared';
import { useLookups, workOrdersApi } from '../../api/resources';
import { FormModal, type FormField } from '../../components/modal';
import { useToast } from '../../components/Toast';
import { useSession } from '../../lib/session';
import { LockBadge } from '../../realtime/LockBadge';
import { useWorkOrderLock } from '../../realtime/useWorkOrderLock';
import { PRIORITY_OPTIONS } from '../shared/options';
import { PartItemsDraft } from '../shared/PartItemsDraft';

export const TECHNICIANS = ['Luc Fortin', 'Priya Natarajan', 'Marco Bianchi', 'Dee Harper'];
const TECH_OPTIONS = TECHNICIANS.map((t) => ({ value: t, label: t }));
const BAY_OPTIONS = ['Bay 1', 'Bay 2', 'Bay 3', 'Bay 4', 'Yard'].map((b) => ({ value: b, label: b }));

/** Form schema for the details edit form (strings in, typed values out). */
const detailsFormSchema = z.object({
  complaint: z.string().trim().min(5, 'Describe the job (5+ characters)').max(1000),
  status: z.enum(['open', 'in_progress', 'waiting_parts', 'completed', 'invoiced']),
  priority: z.enum(['low', 'medium', 'high', 'critical']),
  technician: z.string().trim().max(80).transform((v) => v || null),
  bay: z.string().trim().max(20).transform((v) => v || null),
  laborHours: z.coerce.number().min(0, 'Hours cannot be negative').max(500),
  laborRate: z.coerce.number().min(0, 'Rate cannot be negative').max(1000),
});

/* ---------------------------------------------------------------------------
 * Create (walk-in)
 * ------------------------------------------------------------------------- */

export function CreateWorkOrderModal({ onClose, onCreated }: { onClose: () => void; onCreated?: (wo: WorkOrder) => void }) {
  const { data } = useLookups();
  const create = workOrdersApi.useCreate();
  const [parts, setParts] = useState<PartItemInput[]>([]);

  const fields: FormField[] = [
    {
      name: 'unitId',
      label: 'Unit',
      type: 'select',
      placeholder: 'Select a unit',
      options: (data?.units ?? []).map((u) => ({ value: u.id, label: u.unitNumber })),
    },
    { name: 'priority', label: 'Priority', type: 'select', options: PRIORITY_OPTIONS },
    { name: 'complaint', label: 'Job description / complaint', type: 'textarea', placeholder: 'What does the customer report?' },
    { name: 'technician', label: 'Technician', type: 'select', placeholder: 'Unassigned', options: TECH_OPTIONS },
    { name: 'bay', label: 'Bay', type: 'select', placeholder: 'Not assigned', options: BAY_OPTIONS },
    { name: 'laborHours', label: 'Estimated labour (hours)', type: 'number', step: '0.25' },
  ];

  return (
    <FormModal
      mode="create"
      entity="work order"
      size="lg"
      fields={fields}
      initialValues={{ unitId: '', priority: 'medium', complaint: '', technician: '', bay: '', laborHours: '0' }}
      schema={createWorkOrderSchema}
      onSubmit={async (values) => {
        const wo = await create.mutateAsync({ ...values, parts });
        onCreated?.(wo);
      }}
      onClose={onClose}
    >
      <div className="flex flex-col gap-2">
        <h3 className="text-[13px] font-medium text-muted">Part items</h3>
        <PartItemsDraft items={parts} onChange={setParts} parts={data?.parts ?? []} />
      </div>
    </FormModal>
  );
}

/* ---------------------------------------------------------------------------
 * Edit details — takes the collaborative `details` lock while open
 * ------------------------------------------------------------------------- */

export function EditWorkOrderModal({ workOrder: wo, onClose }: { workOrder: WorkOrder; onClose: () => void }) {
  const { actor } = useSession();
  const toast = useToast();
  const update = workOrdersApi.useUpdate();
  const lock = useWorkOrderLock(wo.id, 'details');
  const [ready, setReady] = useState(false);
  const { unitNumber } = useLookups();

  // Acquire on open; release happens automatically on save (server) or unmount (hook).
  useEffect(() => {
    let cancelled = false;
    lock.acquire().then((r) => {
      if (cancelled) return;
      if (r.ok) setReady(true);
      else {
        toast({
          tone: 'error',
          message: r.heldBy ? `${r.heldBy.userName} is already editing ${wo.number}'s details` : 'Real-time connection unavailable — try again',
        });
        onClose();
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wo.id]);

  const statusOptions = useMemo(
    () => [wo.status, ...WORK_ORDER_TRANSITIONS[wo.status]].map((s) => ({ value: s, label: WORK_ORDER_STATUS_LABEL[s] })),
    [wo.status],
  );

  if (!ready) return null;

  const canCost = can(actor.role, 'workorder:view_costing');
  const fields: FormField[] = [
    { name: 'complaint', label: 'Job description / complaint', type: 'textarea' },
    { name: 'status', label: 'Status', type: 'select', options: statusOptions, hint: 'Only valid next steps are listed' },
    { name: 'priority', label: 'Priority', type: 'select', options: PRIORITY_OPTIONS },
    { name: 'technician', label: 'Technician', type: 'select', placeholder: 'Unassigned', options: TECH_OPTIONS },
    { name: 'bay', label: 'Bay', type: 'select', placeholder: 'Not assigned', options: BAY_OPTIONS },
    { name: 'laborHours', label: 'Labour (hours)', type: 'number', step: '0.25' },
    { name: 'laborRate', label: 'Labour rate ($/h)', type: 'number', step: '1', disabled: !canCost, hint: canCost ? undefined : 'Owners and dispatchers set pricing' },
  ];

  return (
    <FormModal
      mode="edit"
      entity="work order"
      title={`Edit ${wo.number}`}
      subtitle={`${unitNumber(wo.unitId)} · details are locked for others while you edit`}
      headerExtra={lock.lock && <LockBadge lock={lock.lock} />}
      fields={fields}
      initialValues={{
        complaint: wo.complaint,
        status: wo.status,
        priority: wo.priority,
        technician: wo.technician ?? '',
        bay: wo.bay ?? '',
        laborHours: String(wo.laborHours),
        laborRate: String(wo.laborRate),
      }}
      schema={detailsFormSchema}
      onSubmit={async (values, changed) => {
        const input = Object.fromEntries(changed.map((k) => [k, values[k as keyof typeof values]])) as UpdateWorkOrderInput;
        await update.mutateAsync({ id: wo.id, input });
      }}
      onClose={() => {
        lock.release();
        onClose();
      }}
    />
  );
}
