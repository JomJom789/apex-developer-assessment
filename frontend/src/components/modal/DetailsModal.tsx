import type { ReactNode } from 'react';
import { Modal } from './Modal';

export interface DetailItem {
  label: string;
  value: ReactNode;
  full?: boolean;
}

export interface DetailSection {
  title?: string;
  items: DetailItem[];
}

/** Read-only record view: labelled sections + optional actions in the footer. */
export function DetailsModal({
  title,
  subtitle,
  headerExtra,
  sections,
  footer,
  children,
  onClose,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  headerExtra?: ReactNode;
  sections: DetailSection[];
  footer?: ReactNode;
  children?: ReactNode;
  onClose: () => void;
}) {
  return (
    <Modal title={title} subtitle={subtitle} headerExtra={headerExtra} onClose={onClose} footer={footer} size="lg">
      <div className="flex flex-col gap-6">
        {sections.map((s, i) => (
          <section key={s.title ?? i}>
            {s.title && <h3 className="mb-3 text-sm font-semibold text-muted">{s.title}</h3>}
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
              {s.items.map((it) => (
                <div key={it.label} className={it.full ? 'sm:col-span-2' : undefined}>
                  <dt className="text-xs text-faint">{it.label}</dt>
                  <dd className="mt-0.5 text-sm break-words">{it.value ?? '—'}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        {children}
      </div>
    </Modal>
  );
}
