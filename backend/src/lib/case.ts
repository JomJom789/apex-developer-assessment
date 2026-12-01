/**
 * Shallow snake_case <-> camelCase key conversion between Postgres rows and
 * domain objects. Values are left untouched (arrays such as `services` stay as-is).
 */

const snakeToCamel = (k: string) => k.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
const camelToSnake = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

export function toCamel<T>(row: unknown): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row as Record<string, unknown>)) out[snakeToCamel(k)] = v;
  return out as T;
}

export function toSnake(obj: object): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[camelToSnake(k)] = v;
  }
  return out;
}
