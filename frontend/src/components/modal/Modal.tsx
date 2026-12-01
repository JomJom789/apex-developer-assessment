import { cn as clsx } from '../../lib/cn';
import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useEscape } from '../ui';

export interface ModalProps {
  title: ReactNode;
  subtitle?: ReactNode;
  /** Extra header content (e.g. a lock badge). */
  headerExtra?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  /** Prevent closing on backdrop click (e.g. while a form is dirty). */
  dismissible?: boolean;
}

const SIZES = { sm: 'sm:max-w-md', md: 'sm:max-w-xl', lg: 'sm:max-w-3xl' };

/**
 * Base modal used by every dialog (form, confirm, details).
 * Accessible: role=dialog, labelled title, Esc to close, focus moved inside
 * and restored to the trigger on close. Bottom sheet on mobile.
 */
export function Modal({ title, subtitle, headerExtra, onClose, children, footer, size = 'md', dismissible = true }: ModalProps) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  useEscape(onClose);

  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    const first = panel.current?.querySelector<HTMLElement>(
      'input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[data-autofocus]',
    );
    (first ?? panel.current)?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
      trigger?.focus?.();
    };
  }, []);

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-scrim backdrop-blur-[2px] sm:items-center sm:p-6"
      onMouseDown={() => dismissible && onClose()}
    >
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onMouseDown={(e) => e.stopPropagation()}
        className={clsx(
          'modal-in flex max-h-[94dvh] w-full flex-col rounded-t-2xl border border-line-strong bg-panel shadow-2xl outline-none sm:rounded-xl',
          SIZES[size],
        )}
      >
        <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-semibold">
              {title}
            </h2>
            {subtitle && <div className="mt-0.5 text-sm text-muted">{subtitle}</div>}
            {headerExtra && <div className="mt-2">{headerExtra}</div>}
          </div>
          <button onClick={onClose} className="rounded-md p-1.5 text-muted hover:bg-raised hover:text-fg" aria-label="Close">
            <X className="size-4" />
          </button>
        </header>
        <div className="scrollbar-thin overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3">{footer}</footer>
        )}
      </div>
    </div>,
    document.body,
  );
}
