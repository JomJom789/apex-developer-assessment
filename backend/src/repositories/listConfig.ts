import { PRIORITY_RANK, type ListQuery, type Paginated, type Priority } from '@apex/shared';

/**
 * Per-resource list configuration. Sort keys, search fields and filters are
 * WHITELISTED here and mapped to known columns. Client input selects from
 * these lists; it is never interpolated into a query as an identifier.
 */

export type ResourceName = 'work_orders' | 'incidents' | 'parts' | 'units' | 'customers';

export interface ListConfig {
  table: string;
  /** API sort key -> DB column */
  sort: Record<string, string>;
  /** Text columns searched with ILIKE */
  search: string[];
  /** API filter key -> DB column (equality only) */
  filters: Record<string, string>;
}

export const LIST_CONFIG: Record<ResourceName, ListConfig> = {
  work_orders: {
    table: 'work_orders',
    sort: {
      number: 'number',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
      priority: 'priority_rank',
      status: 'status',
      expectedAt: 'expected_at',
    },
    search: ['number', 'complaint', 'technician'],
    filters: { status: 'status', priority: 'priority', source: 'source' },
  },
  incidents: {
    table: 'incidents',
    sort: {
      number: 'number',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
      priority: 'priority_rank',
      status: 'status',
    },
    search: ['number', 'driver_name', 'location', 'description'],
    filters: { status: 'status', priority: 'priority', issueType: 'issue_type' },
  },
  parts: {
    table: 'parts',
    sort: {
      partNumber: 'part_number',
      description: 'description',
      category: 'category',
      unitPrice: 'unit_price',
      onHand: 'on_hand',
    },
    search: ['part_number', 'description', 'category'],
    filters: { category: 'category' },
  },
  units: {
    table: 'units',
    sort: { unitNumber: 'unit_number', type: 'type', year: 'year', make: 'make' },
    search: ['unit_number', 'vin', 'make', 'model'],
    filters: { type: 'type', customerId: 'customer_id' },
  },
  customers: {
    table: 'customers',
    sort: { name: 'name', contactName: 'contact_name' },
    search: ['name', 'contact_name', 'email'],
    filters: {},
  },
};

/**
 * Makes free-text search safe for PostgREST `or=(col.ilike.*)` filters.
 * Supabase sends values as bound parameters (no SQL string building), and on
 * top of that we keep a conservative allow-list of characters: this drops
 * PostgREST syntax ( , ( ) " ) and LIKE wildcards ( % _ \\ ) so a search
 * can never change the shape of the filter or match everything.
 */
export function sanitizeSearch(raw: string): string {
  return raw
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}\s\-.@/#'&+]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

const snakeToCamel = (k: string) => k.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());

/** In-memory equivalent of the DB list query (same semantics, used by MemoryRepository). */
export function paginateInMemory<T extends object>(rows: T[], q: ListQuery, cfg: ListConfig): Paginated<T> {
  const get = (row: T, col: string): unknown => (row as Record<string, unknown>)[snakeToCamel(col)];
  let items = rows;

  for (const [key, col] of Object.entries(cfg.filters)) {
    const v = q.filters[key];
    if (v !== undefined) items = items.filter((r) => String(get(r, col)) === v);
  }

  if (q.search) {
    const term = q.search.toLowerCase();
    items = items.filter((r) => cfg.search.some((col) => String(get(r, col) ?? '').toLowerCase().includes(term)));
  }

  const col = cfg.sort[q.sort] ?? Object.values(cfg.sort)[0];
  const dir = q.order === 'asc' ? 1 : -1;
  const value = (r: T) =>
    col === 'priority_rank' ? PRIORITY_RANK[get(r, 'priority') as Priority] : get(r, col);
  items = [...items].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    if (va === vb) return 0;
    if (va === null || va === undefined) return 1; // nulls last
    if (vb === null || vb === undefined) return -1;
    return (va < vb ? -1 : 1) * dir;
  });

  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / q.pageSize));
  const page = Math.min(q.page, pageCount);
  const start = (page - 1) * q.pageSize;
  return { items: items.slice(start, start + q.pageSize), total, page, pageSize: q.pageSize, pageCount };
}
