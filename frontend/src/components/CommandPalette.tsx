import { cn as clsx } from '../lib/cn';
import { ClipboardList, Search, Truck, Wrench } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import type { SearchResult } from '@apex/shared';
import { useSearch } from '../api/resources';
import { markMilestone } from '../onboarding/milestones';
import { APPS } from './status';

const ICON = { unit: Truck, incident: ClipboardList, work_order: Wrench, rail_alert: Truck } as const;

const QUICK: { label: string; href: string }[] = [
  ...Object.values(APPS).map((a) => ({ label: `Go to ${a.name}`, href: a.href })),
  { label: 'Go to Fleet & customers', href: '/fleet' },
  { label: 'Log a roadside breakdown', href: '/otr?new=1' },
  { label: 'Add a walk-in work order', href: '/shop?new=1' },
];

/**
 * Global search / command palette (Ctrl+K or "/"). Finds units, incidents and
 * work orders across every app and jumps straight to them.
 */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const { data: results = [], isFetching } = useSearch(q);

  useEffect(() => {
    if (open) {
      setQ('');
      setActive(0);
      setTimeout(() => input.current?.focus(), 0);
    }
  }, [open]);

  if (!open) return null;

  const items: { key: string; label: string; sub?: string; href: string; type?: SearchResult['type'] }[] =
    q.trim().length >= 2
      ? results.map((r) => ({ key: `${r.type}-${r.id}`, label: r.title, sub: r.subtitle, href: r.href, type: r.type }))
      : QUICK.map((x) => ({ key: x.href, label: x.label, href: x.href }));

  const go = (href: string) => {
    if (q.trim().length >= 2) markMilestone('search_used');
    onClose();
    navigate(href);
  };

  return createPortal(
    <div className="fixed inset-0 z-[55] flex items-start justify-center bg-scrim p-4 backdrop-blur-[2px] pt-[12vh]" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search"
        onMouseDown={(e) => e.stopPropagation()}
        className="modal-in w-full max-w-xl overflow-hidden rounded-xl border border-line-strong bg-panel shadow-2xl"
      >
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search className="size-4 text-faint" aria-hidden />
          <input
            ref={input}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, items.length - 1));
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              }
              if (e.key === 'Enter' && items[active]) go(items[active].href);
            }}
            placeholder="Search units, work orders, incidents… (try TR-204)"
            className="h-12 flex-1 bg-transparent text-[15px] outline-none placeholder:text-faint"
            aria-label="Search everything"
            maxLength={100}
          />
          {isFetching && <span className="text-xs text-faint">Searching…</span>}
        </div>
        <ul className="scrollbar-thin max-h-[50vh] overflow-y-auto p-2" role="listbox">
          {items.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">No results for “{q}”.</li>}
          {items.map((it, i) => {
            const Icon = it.type ? ICON[it.type] : Search;
            return (
              <li key={it.key} role="option" aria-selected={i === active}>
                <button
                  onMouseEnter={() => setActive(i)}
                  onClick={() => go(it.href)}
                  className={clsx('flex w-full items-center gap-3 rounded-md px-3 py-2 text-left', i === active && 'bg-raised')}
                >
                  <Icon className="size-4 shrink-0 text-muted" aria-hidden />
                  <span className="min-w-0">
                    <span className={clsx('block truncate', it.type && 'ident text-base')}>{it.label}</span>
                    {it.sub && <span className="block truncate text-xs text-muted">{it.sub}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="flex gap-4 border-t border-line px-4 py-2 text-xs text-faint">
          <span>↑↓ to move</span>
          <span>Enter to open</span>
          <span>Esc to close</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
