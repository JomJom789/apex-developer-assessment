import { cn as clsx } from '../../lib/cn';
import type { ReactNode } from 'react';

/**
 * Card used by every grid view. Slots keep cards consistent across apps:
 * identifier + badges on top, body content, meta line, actions footer.
 */
export function Card({
  title,
  subtitle,
  badges,
  children,
  meta,
  actions,
  onClick,
  accent,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  badges?: ReactNode;
  children?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  onClick?: () => void;
  /** Left edge colour for status at a glance. */
  accent?: 'red' | 'amber' | 'green' | 'sky' | 'none';
}) {
  const edge = { red: 'before:bg-apex', amber: 'before:bg-amber', green: 'before:bg-green', sky: 'before:bg-sky', none: 'before:bg-transparent' }[accent ?? 'none'];
  return (
    <article
      onClick={onClick}
      className={clsx(
        'relative flex flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-card transition-[border-color,box-shadow] before:absolute before:inset-y-0 before:left-0 before:w-[3px]',
        edge,
        onClick && 'cursor-pointer hover:border-brand/40 hover:shadow-xl',
      )}
    >
      <div className="flex flex-1 flex-col gap-3 p-4">
        <header className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate">{title}</div>
            {subtitle && <div className="mt-0.5 truncate text-[13px] text-muted">{subtitle}</div>}
          </div>
          {badges && <div className="flex shrink-0 flex-wrap justify-end gap-1">{badges}</div>}
        </header>
        {children && <div className="text-sm">{children}</div>}
        {meta && <div className="mt-auto text-xs text-faint">{meta}</div>}
      </div>
      {actions && (
        <footer className="flex items-center justify-end gap-1 border-t border-line px-2 py-1.5" onClick={(e) => e.stopPropagation()}>
          {actions}
        </footer>
      )}
    </article>
  );
}
