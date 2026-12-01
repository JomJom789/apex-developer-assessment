import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { Paginated } from '@apex/shared';
import { EmptyState, ErrorNote, Loading } from '../ui';
import { DataTable, type Column } from './DataTable';
import { Pagination } from './Pagination';
import { Toolbar, type FilterConfig, type SortOption } from './Toolbar';
import type { ListController } from './useListState';

export interface DataViewProps<T> {
  list: ListController;
  query: UseQueryResult<Paginated<T>>;
  getId: (row: T) => string;
  columns: Column<T>[];
  renderCard: (row: T) => ReactNode;
  sortOptions: SortOption[];
  filters?: FilterConfig[];
  searchPlaceholder?: string;
  toolbarActions?: ReactNode;
  rowActions?: (row: T) => ReactNode;
  onRowClick?: (row: T) => void;
  empty: { title: string; body?: string; action?: ReactNode };
}

/**
 * The one list component used across Shop, OTR, Fleet and Parts:
 * toolbar (search / filters / sort / view toggle) + table OR card grid +
 * pagination (10 / 20 / 40 / 50). Data is paged server-side.
 */
export function DataView<T>(p: DataViewProps<T>) {
  const { state, update } = p.list;
  const data = p.query.data;

  const onSort = (key: string) =>
    update(state.sort === key ? { order: state.order === 'asc' ? 'desc' : 'asc' } : { sort: key, order: 'asc' });

  let body: ReactNode;
  if (p.query.isPending) body = <Loading />;
  else if (p.query.isError) body = <div className="p-4"><ErrorNote error={p.query.error} /></div>;
  else if (!data || data.items.length === 0)
    body = p.list.activeFilterCount ? (
      <EmptyState title="No matches" action={<button className="text-sm text-brand-strong hover:underline" onClick={p.list.clear}>Clear search and filters</button>}>
        Nothing matches the current search or filters.
      </EmptyState>
    ) : (
      <EmptyState title={p.empty.title} action={p.empty.action}>
        {p.empty.body}
      </EmptyState>
    );
  else if (state.view === 'table')
    body = (
      <DataTable
        rows={data.items}
        columns={p.columns}
        getId={p.getId}
        onRowClick={p.onRowClick}
        rowActions={p.rowActions}
        sort={state.sort}
        order={state.order}
        onSort={onSort}
      />
    );
  else
    body = (
      <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
        {data.items.map((row) => (
          <div key={p.getId(row)} className="contents">
            {p.renderCard(row)}
          </div>
        ))}
      </div>
    );

  return (
    <section className="rounded-lg border border-line bg-panel" aria-busy={p.query.isFetching}>
      <Toolbar list={p.list} filters={p.filters} sortOptions={p.sortOptions} searchPlaceholder={p.searchPlaceholder} actions={p.toolbarActions} />
      <div className={p.query.isFetching && !p.query.isPending ? 'opacity-70 transition-opacity' : undefined}>{body}</div>
      {data && data.total > 0 && (
        <Pagination
          page={data.page}
          pageSize={data.pageSize}
          total={data.total}
          pageCount={data.pageCount}
          onPage={(page) => update({ page })}
          onPageSize={(pageSize) => update({ pageSize })}
        />
      )}
    </section>
  );
}
