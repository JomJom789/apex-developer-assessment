import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import type { Paginated } from '@apex/shared';
import { useToast } from '../components/Toast';
import { http } from '../lib/api';

/**
 * Generic CRUD hooks for a REST resource:
 *   GET    /path            -> useList(params)   (paginated, search/sort/filter)
 *   GET    /path/:id        -> useOne(id)
 *   POST   /path            -> useCreate()
 *   PATCH  /path/:id        -> useUpdate()
 *   DELETE /path/:id        -> useRemove()
 * Mutations show a toast and invalidate every query: one change can affect
 * other apps (e.g. a part item changes stock and the dashboard).
 */

export interface ListParams {
  page: number;
  pageSize: number;
  search?: string;
  sort: string;
  order: 'asc' | 'desc';
  [filter: string]: string | number | undefined;
}

interface ResourceOptions<T> {
  /** Base query key, e.g. ['work-orders'] */
  key: QueryKey;
  path: string;
  /** Singular label used in toasts, e.g. "Work order" */
  label: string;
  /** How to name a record in toasts, e.g. wo => wo.number */
  describe?: (row: T) => string;
}

/** Success toast + refresh everything. Shared by generic and custom mutations. */
export function useMutationFeedback() {
  const qc = useQueryClient();
  const toast = useToast();
  return {
    success: (message: string, link?: { to: string; label: string }) => {
      toast({ tone: 'success', message, link });
      return qc.invalidateQueries();
    },
    refresh: () => qc.invalidateQueries(),
  };
}

export function createResource<T extends { id: string }, CreateInput, UpdateInput = Partial<CreateInput>>(
  opts: ResourceOptions<T>,
) {
  const listKey = (params: ListParams) => [...opts.key, 'list', params] as const;
  const oneKey = (id: string) => [...opts.key, 'one', id] as const;
  const name = (row: T | undefined) => (row && opts.describe ? `${opts.describe(row)} ` : '');

  const useMutationToast = useMutationFeedback;

  return {
    keys: { all: opts.key, list: listKey, one: oneKey },

    useList(params: ListParams, enabled = true) {
      return useQuery({
        queryKey: listKey(params),
        queryFn: () => http.get<Paginated<T>>(opts.path, params),
        placeholderData: keepPreviousData, // no flicker when paging / searching
        enabled,
      });
    },

    useOne(id: string | null | undefined) {
      return useQuery({
        queryKey: oneKey(id ?? ''),
        queryFn: () => http.get<T>(`${opts.path}/${id}`),
        enabled: !!id,
      });
    },

    useCreate() {
      const t = useMutationToast();
      return useMutation({
        mutationFn: (input: CreateInput) => http.post<T>(opts.path, input),
        onSuccess: (row) => t.success(`${opts.label} ${name(row)}added`),
      });
    },

    useUpdate() {
      const t = useMutationToast();
      return useMutation({
        mutationFn: ({ id, input }: { id: string; input: UpdateInput }) => http.patch<T>(`${opts.path}/${id}`, input),
        onSuccess: (row) => t.success(`${opts.label} ${name(row)}updated`),
      });
    },

    useRemove() {
      const t = useMutationToast();
      return useMutation({
        mutationFn: (id: string) => http.delete<T>(`${opts.path}/${id}`),
        onSuccess: (row) => t.success(`${opts.label} ${name(row)}deleted`),
      });
    },
  };
}
