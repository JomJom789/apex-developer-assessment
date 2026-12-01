import { useCallback, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PAGE_SIZES, type PageSize } from '@apex/shared';
import type { ListParams } from '../../api/createResource';

export type ViewMode = 'table' | 'grid';

export interface ListState {
  page: number;
  pageSize: PageSize;
  search: string;
  sort: string;
  order: 'asc' | 'desc';
  filters: Record<string, string>;
  view: ViewMode;
}

interface Options {
  /** Persist view mode + page size per list (localStorage). */
  storageKey: string;
  defaultSort: string;
  defaultOrder?: 'asc' | 'desc';
  filterKeys?: string[];
}

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * State for a searchable / sortable / filterable / paginated list.
 * Filters can be pre-set from the URL (e.g. /shop?status=completed from the dashboard).
 * Changing search, filters or page size returns to page 1.
 */
export function useListState({ storageKey, defaultSort, defaultOrder = 'desc', filterKeys = [] }: Options) {
  const [params] = useSearchParams();
  const [state, setState] = useState<ListState>(() => {
    const saved = load<{ view?: ViewMode; pageSize?: number }>(`apex.list.${storageKey}`, {});
    const filters: Record<string, string> = {};
    for (const k of filterKeys) {
      const v = params.get(k);
      if (v) filters[k] = v;
    }
    return {
      page: 1,
      pageSize: (PAGE_SIZES as readonly number[]).includes(saved.pageSize ?? 0) ? (saved.pageSize as PageSize) : 10,
      search: params.get('q') ?? '',
      sort: defaultSort,
      order: defaultOrder,
      filters,
      view: saved.view ?? 'table',
    };
  });

  const persist = (next: ListState) => {
    try {
      localStorage.setItem(`apex.list.${storageKey}`, JSON.stringify({ view: next.view, pageSize: next.pageSize }));
    } catch {
      /* ignore */
    }
  };

  const update = useCallback(
    (patch: Partial<ListState>) =>
      setState((s) => {
        const resetPage = 'search' in patch || 'filters' in patch || 'pageSize' in patch || 'sort' in patch || 'order' in patch;
        const next = { ...s, ...patch, page: patch.page ?? (resetPage ? 1 : s.page) };
        persist(next);
        return next;
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [storageKey],
  );

  const setFilter = useCallback(
    (key: string, value: string) =>
      setState((s) => {
        const filters = { ...s.filters };
        if (value) filters[key] = value;
        else delete filters[key];
        return { ...s, filters, page: 1 };
      }),
    [],
  );

  /** Params for the API (server-side pagination / search / sort / filter). */
  const apiParams: ListParams = {
    page: state.page,
    pageSize: state.pageSize,
    search: state.search.trim() || undefined,
    sort: state.sort,
    order: state.order,
    ...state.filters,
  };

  const activeFilterCount = Object.keys(state.filters).length + (state.search ? 1 : 0);
  const clear = () => update({ search: '', filters: {} });

  return { state, update, setFilter, apiParams, activeFilterCount, clear };
}

export type ListController = ReturnType<typeof useListState>;
