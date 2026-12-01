import { cn as clsx } from '../../lib/cn';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, LayoutGrid, List, Search, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Select } from '../ui';
import { markMilestone } from '../../onboarding/milestones';
import type { ListController, ViewMode } from './useListState';

export interface FilterConfig {
  key: string;
  label: string;
  options: { value: string; label: string }[];
}

export interface SortOption {
  value: string;
  label: string;
}

/**
 * One-line row that scrolls sideways instead of wrapping or overflowing when space runs out.
 * Faded edges appear only on the side(s) with more content, so it is clear the row scrolls.
 */
function ScrollRow({ children, label }: { children: ReactNode; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setEdges((e) => (e.left === left && e.right === right ? e : { left, right }));
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    for (const child of Array.from(el.children)) ro.observe(child);
    return () => ro.disconnect();
  }, [measure, children]);

  const fade = '24px';
  const mask =
    edges.left || edges.right
      ? `linear-gradient(to right, ${edges.left ? 'transparent' : '#000'} 0, #000 ${edges.left ? fade : '0'}, #000 calc(100% - ${edges.right ? fade : '0px'}), ${edges.right ? 'transparent' : '#000'} 100%)`
      : undefined;

  return (
    <div
      ref={ref}
      role="group"
      aria-label={label}
      onScroll={measure}
      style={{ maskImage: mask, WebkitMaskImage: mask }}
      // py-1/-my-1 keeps focus rings from being clipped by the scroll container.
      className="scroll-row -mx-4 -my-1 flex flex-nowrap items-center gap-2 overflow-x-auto overscroll-x-contain scroll-px-4 px-4 py-1 [&>*]:shrink-0"
    >
      {children}
    </div>
  );
}

/** Debounced search so we don't send a request per keystroke. */
function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  useEffect(() => {
    if (text === value) return;
    const t = setTimeout(() => onChange(text), 300);
    return () => clearTimeout(t);
  }, [text, value, onChange]);
  return (
    <div className="relative min-w-0 flex-1 sm:max-w-xs">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" aria-hidden />
      <input
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        aria-label="Search"
        maxLength={100}
        className="h-9 w-full rounded-lg border border-line-strong bg-panel pr-8 pl-9 text-sm placeholder:text-faint transition-[border-color,box-shadow] focus:border-brand focus:ring-3 focus:ring-brand/15 focus:outline-none"
      />
      {text && (
        <button onClick={() => setText('')} className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-faint hover:text-fg" aria-label="Clear search">
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
}

export function ViewToggle({ value, onChange }: { value: ViewMode; onChange: (v: ViewMode) => void }) {
  const item = (mode: ViewMode, icon: ReactNode, label: string) => (
    <button
      onClick={() => {
        onChange(mode);
        if (mode === 'grid') markMilestone('view_toggled');
      }}
      aria-pressed={value === mode}
      title={`${label} view`}
      className={clsx('flex h-7 items-center gap-1.5 rounded px-2 text-xs', value === mode ? 'bg-panel font-medium text-brand-strong shadow-card' : 'text-muted hover:text-fg')}
    >
      {icon}
      <span className="hidden md:inline">{label}</span>
    </button>
  );
  return (
    <div role="group" aria-label="View" data-tour="view-toggle" className="flex rounded-md border border-line-strong bg-ink p-0.5">
      {item('table', <List className="size-3.5" />, 'Table')}
      {item('grid', <LayoutGrid className="size-3.5" />, 'Grid')}
    </div>
  );
}

export function Toolbar({
  list,
  filters = [],
  sortOptions,
  searchPlaceholder = 'Search…',
  actions,
}: {
  list: ListController;
  filters?: FilterConfig[];
  sortOptions: SortOption[];
  searchPlaceholder?: string;
  actions?: ReactNode;
}) {
  const { state, update, setFilter, activeFilterCount, clear } = list;
  return (
    <div data-tour="list-toolbar" className="flex flex-col gap-3 border-b border-line p-4">
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={state.search} onChange={(search) => update({ search })} placeholder={searchPlaceholder} />
        <div className="ml-auto flex items-center gap-2">
          <ViewToggle value={state.view} onChange={(view) => update({ view, page: state.page })} />
          {actions}
        </div>
      </div>
      <ScrollRow label="Filters and sort">
        {filters.map((f) => (
          <Select
            key={f.key}
            aria-label={f.label}
            value={state.filters[f.key] ?? ''}
            onChange={(e) => setFilter(f.key, e.target.value)}
            className={clsx('h-8 w-auto text-[13px]', state.filters[f.key] && 'border-brand text-brand-strong')}
          >
            <option value="">{f.label}: all</option>
            {f.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        ))}
        <div className="flex items-center gap-1">
          <Select aria-label="Sort by" value={state.sort} onChange={(e) => update({ sort: e.target.value })} className="h-8 w-auto text-[13px]">
            {sortOptions.map((o) => (
              <option key={o.value} value={o.value}>
                Sort: {o.label}
              </option>
            ))}
          </Select>
          <button
            onClick={() => update({ order: state.order === 'asc' ? 'desc' : 'asc' })}
            className="flex size-8 items-center justify-center rounded-md border border-line-strong text-muted hover:text-fg"
            aria-label={state.order === 'asc' ? 'Ascending — switch to descending' : 'Descending — switch to ascending'}
            title={state.order === 'asc' ? 'Ascending' : 'Descending'}
          >
            {state.order === 'asc' ? <ArrowUpNarrowWide className="size-4" /> : <ArrowDownWideNarrow className="size-4" />}
          </button>
        </div>
        {activeFilterCount > 0 && (
          <button onClick={clear} className="text-[13px] whitespace-nowrap text-brand-strong hover:underline">
            Clear filters
          </button>
        )}
      </ScrollRow>
    </div>
  );
}
