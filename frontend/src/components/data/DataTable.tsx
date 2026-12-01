import { cn as clsx } from '../../lib/cn';
import { ArrowDown, ArrowUp } from 'lucide-react';
import type { ReactNode } from 'react';

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  /** API sort key; makes the header clickable. */
  sortKey?: string;
  className?: string;
  /** Hide below this breakpoint to keep tables readable on small screens. */
  hideBelow?: 'sm' | 'md' | 'lg';
  align?: 'left' | 'right';
}

const HIDE = { sm: 'hidden sm:table-cell', md: 'hidden md:table-cell', lg: 'hidden lg:table-cell' };

export function DataTable<T>({
  rows,
  columns,
  getId,
  onRowClick,
  rowActions,
  sort,
  order,
  onSort,
}: {
  rows: T[];
  columns: Column<T>[];
  getId: (row: T) => string;
  onRowClick?: (row: T) => void;
  rowActions?: (row: T) => ReactNode;
  sort: string;
  order: 'asc' | 'desc';
  onSort: (key: string) => void;
}) {
  return (
    <div className="scrollbar-thin overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead>
          <tr className="border-b border-line text-xs text-faint">
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                aria-sort={c.sortKey && sort === c.sortKey ? (order === 'asc' ? 'ascending' : 'descending') : undefined}
                className={clsx('px-4 py-2.5 font-medium', c.hideBelow && HIDE[c.hideBelow], c.align === 'right' && 'text-right')}
              >
                {c.sortKey ? (
                  <button onClick={() => onSort(c.sortKey!)} className="inline-flex items-center gap-1 hover:text-fg">
                    {c.header}
                    {sort === c.sortKey && (order === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
                  </button>
                ) : (
                  c.header
                )}
              </th>
            ))}
            {rowActions && <th className="px-4 py-2.5" aria-label="Actions" />}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={getId(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={clsx('border-b border-line/70 last:border-0', onRowClick && 'cursor-pointer hover:bg-raised/60')}
            >
              {columns.map((c) => (
                <td key={c.key} className={clsx('px-4 py-3 align-middle', c.hideBelow && HIDE[c.hideBelow], c.align === 'right' && 'text-right', c.className)}>
                  {c.render(row)}
                </td>
              ))}
              {rowActions && (
                <td className="px-2 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                  {rowActions(row)}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
