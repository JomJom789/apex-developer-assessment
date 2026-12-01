import { cn as clsx } from '../../lib/cn';
import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import type { ZodType } from 'zod';
import { ApiError } from '../../lib/api';
import { fromLocalInput } from '../../lib/format';
import { Button, ErrorNote, Field, Input, Select, Textarea } from '../ui';
import { Modal } from './Modal';

export type FieldType = 'text' | 'textarea' | 'number' | 'select' | 'datetime' | 'email' | 'tel';

export interface FormField {
  name: string;
  label: string;
  type?: FieldType;
  options?: { value: string; label: string }[];
  placeholder?: string;
  hint?: string;
  /** Full row on desktop (default: half). */
  full?: boolean;
  step?: string;
  disabled?: boolean;
  /** Hide in create or edit mode. */
  only?: 'create' | 'edit';
}

export type FormValues = Record<string, string>;

export interface FormModalProps<Out> {
  mode: 'create' | 'edit';
  /** Entity name, e.g. "work order" -> "Add work order" / "Edit work order". */
  entity: string;
  title?: string;
  subtitle?: ReactNode;
  headerExtra?: ReactNode;
  fields: FormField[];
  initialValues: FormValues;
  /** Zod schema for the FULL form; the same schema the API uses. */
  schema: ZodType<Out>;
  /**
   * Receives parsed values. In edit mode `changed` lists the fields the user
   * actually changed, so callers can PATCH only those.
   */
  onSubmit: (values: Out, changed: string[]) => Promise<unknown>;
  onClose: () => void;
  submitLabel?: string;
  children?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
}

/**
 * One reusable modal for Create AND Edit. Validates with zod on submit
 * (same schema as the server), shows per-field messages, maps server-side
 * validation errors back onto fields, and asks before discarding changes.
 */
export function FormModal<Out>({
  mode,
  entity,
  title,
  subtitle,
  headerExtra,
  fields,
  initialValues,
  schema,
  onSubmit,
  onClose,
  submitLabel,
  children,
  size = 'md',
}: FormModalProps<Out>) {
  const [values, setValues] = useState<FormValues>(initialValues);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const visible = fields.filter((f) => !f.only || f.only === mode);
  const changed = useMemo(
    () => visible.filter((f) => (values[f.name] ?? '') !== (initialValues[f.name] ?? '')).map((f) => f.name),
    [values, initialValues, visible],
  );
  const dirty = changed.length > 0;

  const set = (name: string, value: string) => {
    setValues((v) => ({ ...v, [name]: value }));
    if (errors[name]) setErrors(({ [name]: _gone, ...rest }) => rest);
  };

  const requestClose = () => (dirty && !submitting ? setConfirmDiscard(true) : onClose());

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (mode === 'edit' && !dirty) return onClose();

    // Convert UI representations (datetime-local) before validating.
    const raw: Record<string, unknown> = { ...values };
    for (const f of visible) if (f.type === 'datetime') raw[f.name] = fromLocalInput(values[f.name] ?? '');

    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? '');
        if (key && !next[key]) next[key] = issue.message;
      }
      setErrors(next);
      if (!Object.keys(next).some((k) => visible.some((f) => f.name === k))) {
        setFormError(new Error(parsed.error.issues[0]?.message ?? 'Check the form'));
      }
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit(parsed.data, changed);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      setFormError(err);
    } finally {
      setSubmitting(false);
    }
  }

  const heading = title ?? `${mode === 'create' ? 'Add' : 'Edit'} ${entity}`;
  const formId = `form-${entity.replace(/\s+/g, '-')}`;

  return (
    <Modal
      title={heading}
      subtitle={subtitle}
      headerExtra={headerExtra}
      onClose={requestClose}
      dismissible={!dirty}
      size={size}
      footer={
        confirmDiscard ? (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <span className="text-sm text-amber">Discard your unsaved changes?</span>
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" onClick={() => setConfirmDiscard(false)}>
                Keep editing
              </Button>
              <Button size="sm" variant="danger" onClick={onClose}>
                Discard
              </Button>
            </div>
          </div>
        ) : (
          <>
            <Button variant="ghost" onClick={requestClose}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" form={formId} loading={submitting}>
              {submitLabel ?? (mode === 'create' ? `Add ${entity}` : 'Save changes')}
            </Button>
          </>
        )
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {visible.map((f) => (
            <Field key={f.name} label={f.label} error={errors[f.name]} hint={f.hint} className={clsx((f.full || f.type === 'textarea') && 'sm:col-span-2')}>
              {(id) => <FieldInput id={id} field={f} value={values[f.name] ?? ''} onChange={(v) => set(f.name, v)} invalid={!!errors[f.name]} />}
            </Field>
          ))}
        </div>
        {children}
        <ErrorNote error={formError} />
      </form>
    </Modal>
  );
}

function FieldInput({
  id,
  field: f,
  value,
  onChange,
  invalid,
}: {
  id: string;
  field: FormField;
  value: string;
  onChange: (v: string) => void;
  invalid: boolean;
}) {
  const common = {
    id,
    disabled: f.disabled,
    'aria-invalid': invalid || undefined,
    className: invalid ? 'border-apex/70' : undefined,
  };
  switch (f.type) {
    case 'textarea':
      return <Textarea {...common} value={value} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />;
    case 'select':
      return (
        <Select {...common} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">{f.placeholder ?? 'Select…'}</option>
          {f.options?.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      );
    case 'number':
      return <Input {...common} type="number" inputMode="decimal" step={f.step ?? 'any'} value={value} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />;
    case 'datetime':
      return <Input {...common} type="datetime-local" value={value} onChange={(e) => onChange(e.target.value)} />;
    default:
      return <Input {...common} type={f.type ?? 'text'} value={value} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />;
  }
}
