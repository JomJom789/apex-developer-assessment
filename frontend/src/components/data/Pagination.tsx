import { ChevronLeft, ChevronRight } from 'lucide-react';
import { PAGE_SIZES, type PageSize } from '@apex/shared';
import { Select } from '../ui';

/** Page-size picker (10/20/40/50) + "1–10 of 42" + prev/next with page numbers. */
export function Pagination({
  page,
  pageSize,
  total,
  pageCount,
  onPage,
  onPageSize,
}: {
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
  onPage: (p: number) => void;
  onPageSize: (s: PageSize) => void;
}) {
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  // Compact page list: 1 … 4 5 6 … 12
  const pages: (number | '…')[] = [];
  for (let p = 1; p <= pageCount; p++) {
    if (p === 1 || p === pageCount || Math.abs(p - page) <= 1) pages.push(p);
    else if (pages.at(-1) !== '…') pages.push('…');
  }

  const btn = 'flex h-8 min-w-8 items-center justify-center rounded-md px-2 text-sm tabular disabled:opacity-40';

  return (
    <nav aria-label="Pagination" className="flex flex-col-reverse items-center justify-between gap-3 border-t border-line px-4 py-3 sm:flex-row">
      <div className="flex items-center gap-2 text-sm text-muted">
        <label htmlFor="page-size">Rows</label>
        <Select id="page-size" className="h-8 w-[76px] pr-7 pl-2.5" value={pageSize} onChange={(e) => onPageSize(Number(e.target.value) as PageSize)}>
          {PAGE_SIZES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Select>
        <span className="tabular">
          {from}–{to} of {total}
        </span>
      </div>
      <div className="flex items-center gap-1">
        <button className={`${btn} text-muted hover:bg-raised`} onClick={() => onPage(page - 1)} disabled={page <= 1} aria-label="Previous page">
          <ChevronLeft className="size-4" />
        </button>
        {pages.map((p, i) =>
          p === '…' ? (
            <span key={`gap-${i}`} className="px-1 text-faint">
              …
            </span>
          ) : (
            <button
              key={p}
              onClick={() => onPage(p)}
              aria-current={p === page ? 'page' : undefined}
              className={`${btn} ${p === page ? 'bg-brand-soft font-semibold text-brand-strong' : 'text-muted hover:bg-raised'}`}
            >
              {p}
            </button>
          ),
        )}
        <button className={`${btn} text-muted hover:bg-raised`} onClick={() => onPage(page + 1)} disabled={page >= pageCount} aria-label="Next page">
          <ChevronRight className="size-4" />
        </button>
      </div>
    </nav>
  );
}
