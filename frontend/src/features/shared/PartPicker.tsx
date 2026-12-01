import clsx from 'clsx';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import type { Part } from '@apex/shared';
import { formatMoney } from '../../lib/format';

/** Searchable part combobox (by number, description or category) with stock levels. */
export function PartPicker({
  parts,
  onPick,
  placeholder = 'Search parts…',
  icon,
  disabled,
}: {
  parts: Part[];
  onPick: (p: Part) => void;
  placeholder?: string;
  icon?: ReactNode;
  disabled?: boolean;
}) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLInputElement>(null);

  const matches = useMemo(() => {
    const t = q.trim().toLowerCase();
    return parts
      .filter((p) => !t || `${p.partNumber} ${p.description} ${p.category}`.toLowerCase().includes(t))
      .slice(0, 8);
  }, [parts, q]);

  const pick = (p: Part) => {
    onPick(p);
    setQ('');
    setOpen(false);
    ref.current?.focus();
  };

  return (
    <div className="relative">
      <div className="flex items-center gap-2 rounded-lg border border-dashed border-line-strong bg-panel px-3 focus-within:border-brand">
        <span className="text-faint">{icon}</span>
        <input
          ref={ref}
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          disabled={disabled}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, matches.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === 'Enter' && open && matches[active]) {
              e.preventDefault();
              pick(matches[active]);
            } else if (e.key === 'Escape') setOpen(false);
          }}
          placeholder={placeholder}
          className="h-9 flex-1 bg-transparent text-sm outline-none placeholder:text-faint disabled:opacity-50"
        />
      </div>
      {open && matches.length > 0 && (
        <ul role="listbox" className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-md border border-line-strong bg-panel p-1 shadow-xl">
          {matches.map((p, i) => {
            const low = p.onHand <= p.reorderPoint;
            return (
              <li key={p.id} role="option" aria-selected={i === active}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(p)}
                  className={clsx('flex w-full items-center gap-3 rounded px-2 py-1.5 text-left', i === active && 'bg-raised')}
                >
                  <span className="min-w-0 flex-1">
                    <span className="ident block text-[15px]">{p.partNumber}</span>
                    <span className="block truncate text-xs text-muted">{p.description}</span>
                  </span>
                  <span className="text-right text-xs">
                    <span className="block tabular">{formatMoney(p.unitPrice)}</span>
                    <span className={clsx('block tabular', low ? 'text-amber' : 'text-faint')}>{p.onHand} on hand</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
