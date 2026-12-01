import { Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import {
  convertIncidentSchema,
  createIncidentSchema,
  ISSUE_TYPE_LABEL,
  type Incident,
  type PartItemInput,
  type UpdateIncidentInput,
} from '@apex/shared';
import { useIncidentMutations, useJobSuggestion, useLookups } from '../../api/resources';
import { FormModal, type FormField } from '../../components/modal';
import { LockBadge } from '../../realtime/LockBadge';
import { useEditSession } from '../../realtime/useWorkOrderLock';
import { toLocalInput } from '../../lib/format';
import { ISSUE_OPTIONS, PRIORITY_OPTIONS } from '../shared/options';
import { PartItemsDraft } from '../shared/PartItemsDraft';
import { TECHNICIANS } from '../shop/workOrderForms';

/* ---------------------------------------------------------------------------
 * Create / edit incident — one modal, two modes
 * ------------------------------------------------------------------------- */

export function IncidentFormModal({
  incident,
  onClose,
  onCreated,
}: {
  incident?: Incident;
  onClose: () => void;
  onCreated?: (i: Incident) => void;
}) {
  const { data } = useLookups();
  const m = useIncidentMutations();
  const mode = incident ? 'edit' : 'create';
  // Editing locks the incident for everyone else until this form is saved or closed.
  const session = useEditSession('incident', incident?.id, {
    label: incident?.number ?? 'this incident',
    onDenied: onClose,
    enabled: !!incident,
  });

  const fields: FormField[] = [
    {
      name: 'unitId',
      label: 'Unit',
      type: 'select',
      placeholder: 'Select the trailer',
      options: (data?.units ?? []).filter((u) => u.type !== 'rail_reefer').map((u) => ({ value: u.id, label: u.unitNumber })),
      only: 'create',
    },
    { name: 'priority', label: 'Priority', type: 'select', options: PRIORITY_OPTIONS },
    { name: 'issueType', label: 'Issue', type: 'select', options: ISSUE_OPTIONS },
    { name: 'driverName', label: 'Driver name' },
    { name: 'driverPhone', label: 'Driver phone', type: 'tel', placeholder: '(416) 555-0100' },
    { name: 'location', label: 'Location', full: true, placeholder: 'Highway, direction, nearest exit, city' },
    { name: 'description', label: 'What happened?', type: 'textarea', placeholder: 'Symptoms, load type, safety concerns…' },
  ];

  // Edit doesn't change the unit, so validate without it.
  const editSchema = createIncidentSchema.omit({ unitId: true });

  if (!session.ready) return null;

  return (
    <FormModal
      mode={mode}
      entity="incident"
      title={incident ? `Edit ${incident.number}` : 'Log roadside breakdown'}
      subtitle={incident ? 'Locked for others while you edit' : undefined}
      headerExtra={session.lock.lock && <LockBadge lock={session.lock.lock} />}
      submitLabel={incident ? 'Save changes' : 'Log incident'}
      fields={fields}
      initialValues={
        incident
          ? {
              priority: incident.priority,
              issueType: incident.issueType,
              driverName: incident.driverName,
              driverPhone: incident.driverPhone,
              location: incident.location,
              description: incident.description,
            }
          : { unitId: '', priority: 'high', issueType: 'tire', driverName: '', driverPhone: '', location: '', description: '' }
      }
      schema={incident ? editSchema : createIncidentSchema}
      onSubmit={async (values, changed) => {
        if (!incident) {
          const d = await m.create.mutateAsync(values as z.infer<typeof createIncidentSchema>);
          onCreated?.(d.incident);
          return;
        }
        const input = Object.fromEntries(changed.map((k) => [k, (values as Record<string, unknown>)[k]])) as UpdateIncidentInput;
        await m.update.mutateAsync({ id: incident.id, input });
      }}
      onClose={onClose}
    />
  );
}

/* ---------------------------------------------------------------------------
 * Convert to Shop work order (pre-filled by simulated Apex AI)
 * ------------------------------------------------------------------------- */

const convertFormSchema = convertIncidentSchema.extend({
  technician: z.string().transform((v) => v || null),
  bay: z.string().transform((v) => v || null),
});

export function ConvertIncidentModal({ incident, onClose }: { incident: Incident; onClose: () => void }) {
  const { data, unitNumber } = useLookups();
  const m = useIncidentMutations();
  const { data: suggestion, isPending } = useJobSuggestion(incident.issueType);
  const [parts, setParts] = useState<PartItemInput[]>([]);
  const [hours, setHours] = useState<string | null>(null);

  // Pre-fill once the suggestion arrives; the user can change everything.
  useEffect(() => {
    if (suggestion) {
      setParts(suggestion.parts.map((p) => ({ partId: p.partId, description: p.description, quantity: p.quantity, unitPrice: p.unitPrice })));
      setHours(String(suggestion.laborHours));
    }
  }, [suggestion]);

  if (isPending || hours === null) return null;

  const fields: FormField[] = [
    { name: 'complaint', label: 'Job description for the shop', type: 'textarea' },
    { name: 'expectedAt', label: 'Expected at shop', type: 'datetime' },
    { name: 'laborHours', label: 'Estimated labour (hours)', type: 'number', step: '0.25' },
    { name: 'technician', label: 'Technician', type: 'select', placeholder: 'Assign later', options: TECHNICIANS.map((t) => ({ value: t, label: t })) },
    { name: 'bay', label: 'Bay', type: 'select', placeholder: 'Assign later', options: ['Bay 1', 'Bay 2', 'Bay 3', 'Bay 4'].map((b) => ({ value: b, label: b })) },
  ];
  const eta = incident.etaAt ?? new Date(Date.now() + 2 * 3_600_000).toISOString();

  return (
    <FormModal
      mode="create"
      entity="work order"
      size="lg"
      title={`Send ${incident.number} to Apex Shop`}
      subtitle={`${unitNumber(incident.unitId)} becomes an incoming unit with a pre-filled work order.`}
      submitLabel="Create work order"
      fields={fields}
      initialValues={{
        complaint: `Tow-in from ${incident.number}: ${ISSUE_TYPE_LABEL[incident.issueType].toLowerCase()} — ${incident.description}`.slice(0, 1000),
        expectedAt: toLocalInput(eta),
        laborHours: hours,
        technician: '',
        bay: '',
      }}
      schema={convertFormSchema}
      onSubmit={(values) => m.convert.mutateAsync({ id: incident.id, input: { ...values, parts } })}
      onClose={onClose}
    >
      <div className="flex flex-col gap-2">
        <div className="flex items-start gap-2 rounded-md border border-line bg-raised/50 px-3 py-2 text-[13px] text-muted">
          <Sparkles className="mt-0.5 size-4 shrink-0 text-brand-strong" aria-hidden />
          <span>
            <span className="text-fg">Suggested by Apex AI (simulated):</span> {suggestion?.laborDescription}. {suggestion?.reason}.
          </span>
        </div>
        <h3 className="text-[13px] font-medium text-muted">Part items</h3>
        <PartItemsDraft items={parts} onChange={setParts} parts={data?.parts ?? []} />
      </div>
    </FormModal>
  );
}
