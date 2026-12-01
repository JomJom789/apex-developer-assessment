import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createRemoteJWKSet, decodeProtectedHeader, jwtVerify, type JWTPayload } from 'jose';
import type { Actor, AuthMode, Role } from '@apex/shared';
import { UnauthorizedError } from '../lib/errors';

/**
 * Who is calling? Every HTTP request and socket connection goes through one of these.
 *
 *  - "supabase": the caller must send a Supabase access token. It is verified
 *    (signature, issuer, audience, expiry) and the role comes from `profiles`,
 *    so a client can never pick its own role.
 *  - "demo": local development without Supabase. Personas are taken from headers.
 *    Refused in production (see config/env.ts).
 */
export interface AuthInput {
  token?: string | null;
  demo?: { name?: string | null; role?: string | null };
}

export interface Authenticator {
  readonly mode: AuthMode;
  authenticate(input: AuthInput): Promise<Actor>;
}

const ROLES: Role[] = ['owner', 'dispatcher', 'technician'];
const DEFAULT_DEMO_ACTOR: Actor = { name: 'Jordan Blake', role: 'owner' };

/* -------------------------------------------------------------------- demo */

export function createDemoAuthenticator(): Authenticator {
  return {
    mode: 'demo',
    async authenticate({ demo }) {
      const role = String(demo?.role ?? '').toLowerCase() as Role;
      const name = demo?.name?.trim().slice(0, 80);
      return {
        name: name || DEFAULT_DEMO_ACTOR.name,
        role: ROLES.includes(role) ? role : DEFAULT_DEMO_ACTOR.role,
      };
    },
  };
}

/* ---------------------------------------------------------------- supabase */

/** Identity proven by a valid token (before the role is looked up). */
export interface VerifiedUser {
  id: string;
  email: string;
  name: string | null;
}

export type TokenVerifier = (token: string) => Promise<VerifiedUser>;
export type ProfileLoader = (user: VerifiedUser) => Promise<Actor>;

const CACHE_TTL_MS = 60_000; // role changes apply within a minute
const CACHE_MAX = 2_000;

/**
 * Token-based authenticator with a short cache, so a burst of requests from one
 * user costs one profile lookup. Built from small parts so tests can inject fakes.
 */
export function createTokenAuthenticator(verify: TokenVerifier, loadProfile: ProfileLoader): Authenticator {
  const cache = new Map<string, { actor: Actor; until: number }>();
  return {
    mode: 'supabase',
    async authenticate({ token }) {
      if (!token) throw new UnauthorizedError();
      const now = Date.now();
      const hit = cache.get(token);
      if (hit && hit.until > now) return hit.actor;

      const user = await verify(token);
      const actor = await loadProfile(user);
      if (cache.size >= CACHE_MAX) {
        for (const [k, v] of cache) if (v.until <= now) cache.delete(k);
        if (cache.size >= CACHE_MAX) cache.clear();
      }
      cache.set(token, { actor, until: now + CACHE_TTL_MS });
      return actor;
    },
  };
}

const metaName = (meta: unknown): string | null => {
  const m = (meta ?? {}) as Record<string, unknown>;
  const v = m.full_name ?? m.name;
  return typeof v === 'string' && v.trim() ? v.trim().slice(0, 80) : null;
};

/**
 * Verifies Supabase access tokens.
 *  - Asymmetric signing keys (default for new projects): checked locally against the
 *    project's public JWKS (cached by jose) — no network call per request.
 *  - Legacy HS256: checked with SUPABASE_JWT_SECRET if set, else asked of Supabase Auth.
 */
export function supabaseTokenVerifier(opts: {
  supabaseUrl: string;
  admin: SupabaseClient;
  jwtSecret?: string | null;
}): TokenVerifier {
  const issuer = `${opts.supabaseUrl.replace(/\/+$/, '')}/auth/v1`;
  const jwks = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));
  const secret = opts.jwtSecret ? new TextEncoder().encode(opts.jwtSecret) : null;
  const expired = () => new UnauthorizedError('Your session has expired. Please sign in again.');

  return async (token) => {
    let alg: string | undefined;
    try {
      alg = decodeProtectedHeader(token).alg;
    } catch {
      throw expired();
    }

    let payload: JWTPayload;
    if (alg === 'HS256' && !secret) {
      const { data, error } = await opts.admin.auth.getUser(token);
      if (error || !data.user) throw expired();
      return { id: data.user.id, email: data.user.email ?? '', name: metaName(data.user.user_metadata) };
    }
    try {
      const verified =
        alg === 'HS256'
          ? await jwtVerify(token, secret!, { issuer, audience: 'authenticated', algorithms: ['HS256'] })
          : await jwtVerify(token, jwks, { issuer, audience: 'authenticated' });
      payload = verified.payload;
    } catch {
      throw expired();
    }
    // Only real signed-in users: never the anon or service_role keys.
    if (!payload.sub || payload.role !== 'authenticated') throw expired();
    return {
      id: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : '',
      name: metaName(payload.user_metadata),
    };
  };
}

/**
 * Role lookup in `public.profiles` (see migrations). New users default to
 * "technician"; emails listed in OWNER_EMAILS are promoted to "owner".
 */
export function supabaseProfileLoader(admin: SupabaseClient, ownerEmails: string[]): ProfileLoader {
  const owners = new Set(ownerEmails.map((e) => e.trim().toLowerCase()).filter(Boolean));
  return async (user) => {
    const email = user.email.toLowerCase();
    // Promote only a CONFIRMED address, so nobody can sign up with an owner's email.
    const confirmed = async () => {
      const { data } = await admin.auth.admin.getUserById(user.id);
      return Boolean(data.user?.email_confirmed_at);
    };
    const { data, error } = await admin
      .from('profiles')
      .select('full_name, role')
      .eq('id', user.id)
      .maybeSingle<{ full_name: string | null; role: Role }>();
    if (error) throw new Error(`profile lookup failed: ${error.message}`);

    const listed = owners.has(email);
    const shouldOwn = listed && data?.role !== 'owner' ? await confirmed() : listed;

    let role: Role = data?.role ?? (shouldOwn ? 'owner' : 'technician');
    let fullName = data?.full_name ?? user.name;
    if (!data) {
      // Users created before the profiles trigger existed.
      const { error: insErr } = await admin
        .from('profiles')
        .upsert({ id: user.id, email, full_name: user.name, role }, { onConflict: 'id', ignoreDuplicates: true });
      if (insErr) throw new Error(`profile create failed: ${insErr.message}`);
    } else if (shouldOwn && role !== 'owner') {
      role = 'owner';
      const { error: upErr } = await admin.from('profiles').update({ role }).eq('id', user.id);
      if (upErr) throw new Error(`profile update failed: ${upErr.message}`);
    }
    fullName = fullName?.trim() || email.split('@')[0] || 'User';
    return { id: user.id, email, name: fullName.slice(0, 80), role };
  };
}

export function createSupabaseAuthenticator(opts: {
  supabaseUrl: string;
  serviceRoleKey: string;
  jwtSecret?: string | null;
  ownerEmails: string[];
}): Authenticator {
  const admin = createClient(opts.supabaseUrl, opts.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return createTokenAuthenticator(
    supabaseTokenVerifier({ supabaseUrl: opts.supabaseUrl, admin, jwtSecret: opts.jwtSecret }),
    supabaseProfileLoader(admin, opts.ownerEmails),
  );
}
