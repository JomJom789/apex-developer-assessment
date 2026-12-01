import type { Actor, ApiErrorBody } from '@apex/shared';
import { API_BASE } from './config';
import { getAccessToken, supabase } from './supabase';

/**
 * Thin typed fetch wrapper. Every request goes through here so headers and errors are consistent.
 * Supabase mode: sends `Authorization: Bearer <access token>`; the server decides the role.
 * Demo mode (local only): sends the chosen persona.
 */

let clientId: string | null = null;
let demoActor: Actor | null = null;
export function setApiClientId(id: string) {
  clientId = id;
}
export function setDemoActor(actor: Actor) {
  demoActor = actor;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }

  /** Field errors from a server-side zod validation failure. */
  get fieldErrors(): Record<string, string> {
    if (this.code !== 'validation_error' || !Array.isArray(this.details)) return {};
    return Object.fromEntries(
      (this.details as { path: string; message: string }[]).map((d) => [d.path, d.message]),
    );
  }
}

type Query = Record<string, string | number | boolean | undefined | null>;

export function toQueryString(q: Query = {}): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) {
    if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
  }
  const s = params.toString();
  return s ? `?${s}` : '';
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (clientId) headers['X-Apex-Client'] = clientId;
  if (supabase) {
    const token = await getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  } else if (demoActor) {
    headers['X-Apex-User'] = demoActor.name;
    headers['X-Apex-Role'] = demoActor.role;
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'network_error', 'Cannot reach the Apex API. Check your connection or that the server is running.');
  }

  const text = await res.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = undefined;
  }
  if (res.status === 401 && supabase) {
    // Session revoked or expired beyond refresh: back to the sign-in screen.
    void supabase.auth.signOut({ scope: 'local' });
  }
  if (!res.ok) {
    const err = (data as ApiErrorBody | undefined)?.error;
    throw new ApiError(res.status, err?.code ?? 'http_error', err?.message ?? `Request failed (${res.status})`, err?.details);
  }
  return data as T;
}

export const http = {
  get: <T>(path: string, query?: Query) => request<T>('GET', `${path}${toQueryString(query)}`),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {}),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, body),
  delete: <T>(path: string) => request<T>('DELETE', path),
};
