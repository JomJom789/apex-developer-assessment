import { cn as clsx } from '../../lib/cn';
import { LoaderCircle } from 'lucide-react';
import {
  forwardRef,
  useEffect,
  useId,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { PRIORITY_LABEL, type Priority } from '@apex/shared';

/* ---------- Button ---------- */

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: 'sm' | 'md';
  loading?: boolean;
  icon?: ReactNode;
}

const variants: Record<Variant, string> = {
  primary: 'bg-brand text-white shadow-card hover:bg-brand-strong',
  secondary: 'bg-panel text-fg border border-line-strong shadow-card hover:border-brand/50 hover:bg-raised',
  ghost: 'text-muted hover:text-brand-strong hover:bg-raised',
  danger: 'bg-apex text-white shadow-card hover:bg-apex/90',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', loading, icon, className, children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      className={clsx(
        'press inline-flex items-center justify-center gap-2 rounded-lg font-medium disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'h-8 px-3 text-[13px]' : 'h-9 px-4 text-sm',
        variants[variant],
        className,
      )}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
});

/* ---------- Surfaces ---------- */

export function Panel({
  title,
  actions,
  children,
  className,
  bodyClassName,
  tour,
}: {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  /** Anchor for the guided tour (data-tour). */
  tour?: string;
}) {
  return (
    <section data-tour={tour} className={clsx('rounded-xl border border-line bg-panel shadow-card', className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          {title && <h2 className="text-[15px] font-semibold">{title}</h2>}
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
      <p className="font-medium">{title}</p>
      {children && <p className="max-w-sm text-sm text-muted">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-muted" role="status">
      <LoaderCircle className="size-4 animate-spin" aria-hidden />
      {label}…
    </div>
  );
}

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null;
  const message = error instanceof Error ? error.message : 'Something went wrong';
  return (
    <p role="alert" className="rounded-md border border-apex/40 bg-apex-soft px-3 py-2 text-sm text-apex">
      {message}
    </p>
  );
}

/* ---------- Badges ---------- */

export type Tone = 'neutral' | 'red' | 'amber' | 'green' | 'sky';

const tones: Record<Tone, string> = {
  neutral: 'bg-raised text-muted border-line-strong',
  red: 'bg-apex-soft text-apex border-apex/30',
  amber: 'bg-amber-soft text-amber border-amber/30',
  green: 'bg-green-soft text-green border-green/30',
  sky: 'bg-sky-soft text-sky border-sky/30',
};

export function Badge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={clsx(
        'inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium whitespace-nowrap',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export const priorityTone: Record<Priority, Tone> = {
  critical: 'red',
  high: 'amber',
  medium: 'sky',
  low: 'neutral',
};

export function PriorityBadge({ priority }: { priority: Priority }) {
  return (
    <Badge tone={priorityTone[priority]}>
      {priority === 'critical' && <span className="pulse-critical size-1.5 rounded-full bg-apex" aria-hidden />}
      {PRIORITY_LABEL[priority]}
    </Badge>
  );
}

export function Dot({ tone }: { tone: Tone }) {
  const color = { neutral: 'bg-faint', red: 'bg-apex', amber: 'bg-amber', green: 'bg-green', sky: 'bg-sky' }[tone];
  return <span className={clsx('inline-block size-2 shrink-0 rounded-full', color)} aria-hidden />;
}

/* ---------- Form fields ---------- */

const fieldBase =
  'w-full rounded-lg border border-line-strong bg-panel px-3 text-sm text-fg placeholder:text-faint transition-[border-color,box-shadow] focus:border-brand focus:ring-3 focus:ring-brand/15 focus:outline-none disabled:bg-raised disabled:opacity-70';

export function Field({
  label,
  error,
  hint,
  children,
  className,
}: {
  label: string;
  error?: string;
  hint?: string;
  children: (id: string) => ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={clsx('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-[13px] font-medium text-muted">
        {label}
      </label>
      {children(id)}
      {error ? (
        <p className="text-xs text-apex">{error}</p>
      ) : hint ? (
        <p className="text-xs text-faint">{hint}</p>
      ) : null}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...rest },
  ref,
) {
  return <input ref={ref} className={clsx(fieldBase, 'h-9', className)} {...rest} />;
});

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={clsx(fieldBase, 'h-9 pr-8', className)} {...rest}>
      {children}
    </select>
  );
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={clsx(fieldBase, 'min-h-20 py-2', className)} {...rest} />;
}

/* ---------- Overlays ---------- */

export function useEscape(onClose: () => void) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
}

export function Drawer({
  onClose,
  children,
  label,
}: {
  onClose: () => void;
  children: ReactNode;
  label: string;
}) {
  useEscape(onClose);
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-scrim backdrop-blur-[2px]" onMouseDown={onClose}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onMouseDown={(e) => e.stopPropagation()}
        className="drawer-in scrollbar-thin flex h-full w-full max-w-xl flex-col overflow-y-auto border-l border-line-strong bg-panel"
      >
        {children}
      </aside>
    </div>
  );
}

/* ---------- Tabs (URL-agnostic) ---------- */

export function Tabs<T extends string>({
  value,
  onChange,
  items,
}: {
  value: T;
  onChange: (v: T) => void;
  items: { value: T; label: string; count?: number }[];
}) {
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-line">
      {items.map((it) => (
        <button
          key={it.value}
          role="tab"
          aria-selected={value === it.value}
          onClick={() => onChange(it.value)}
          className={clsx(
            '-mb-px flex items-center gap-2 border-b-2 px-3 py-2 text-sm whitespace-nowrap',
            value === it.value ? 'border-brand font-medium text-brand-strong' : 'border-transparent text-muted hover:text-fg',
          )}
        >
          {it.label}
          {it.count !== undefined && <span className="tabular text-xs text-faint">{it.count}</span>}
        </button>
      ))}
    </div>
  );
}
