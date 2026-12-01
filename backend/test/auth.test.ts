import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createClient } from '@supabase/supabase-js';
import { SignJWT } from 'jose';
import { io as connect } from 'socket.io-client';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import type { Actor } from '@apex/shared';
import { createApp } from '../src/app';
import { createTokenAuthenticator, supabaseTokenVerifier, type VerifiedUser } from '../src/auth/authenticator';
import { LockManager } from '../src/realtime/lockManager';
import { attachRealtime } from '../src/realtime/socket';
import { MemoryRepository } from '../src/repositories/memoryRepository';

/* A fake Supabase: two valid tokens, roles come from a "profiles" map. */
const USERS: Record<string, VerifiedUser> = {
  'token-tech-0000000001': { id: 'u-tech', email: 'tech@example.com', name: 'Terry Tech' },
  'token-owner-000000001': { id: 'u-owner', email: 'owner@example.com', name: 'Olive Owner' },
};
const PROFILES: Record<string, Actor['role']> = { 'u-tech': 'technician', 'u-owner': 'owner' };

const fakeAuth = () =>
  createTokenAuthenticator(
    async (token) => {
      const u = USERS[token];
      if (!u) throw Object.assign(new Error('bad token'), { status: 401 });
      return u;
    },
    async (u) => ({ id: u.id, email: u.email, name: u.name ?? u.email, role: PROFILES[u.id] }),
  );

// The verifier rejects with UnauthorizedError; mimic that for unknown tokens.
const authWith401 = () => {
  const inner = fakeAuth();
  return {
    mode: inner.mode,
    authenticate: (i: Parameters<typeof inner.authenticate>[0]) =>
      inner.authenticate(i).catch(async (e) => {
        const { UnauthorizedError } = await import('../src/lib/errors');
        throw e instanceof UnauthorizedError ? e : new UnauthorizedError();
      }),
  };
};

const bearer = (t: string) => ({ authorization: `Bearer ${t}` });

describe('Supabase auth mode (HTTP)', () => {
  const app = () => createApp({ repo: new MemoryRepository(), auth: authWith401() }).app;

  it('keeps the health check public and reports the auth mode', async () => {
    const res = await request(app()).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.authMode).toBe('supabase');
  });

  it('rejects requests without a token', async () => {
    const res = await request(app()).get('/api/dashboard');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('unauthorized');
  });

  it('rejects an unknown token', async () => {
    expect((await request(app()).get('/api/me').set(bearer('token-forged-00000001'))).status).toBe(401);
  });

  it('takes the role from the profile, never from client headers', async () => {
    const a = app();
    const me = await request(a)
      .get('/api/me')
      .set({ ...bearer('token-tech-0000000001'), 'x-apex-role': 'owner', 'x-apex-user': 'Mallory' });
    expect(me.body).toMatchObject({ id: 'u-tech', name: 'Terry Tech', role: 'technician' });

    const list = await request(a).get('/api/work-orders').set(bearer('token-tech-0000000001'));
    const id = list.body.items[0].id as string;
    const del = await request(a)
      .delete(`/api/work-orders/${id}`)
      .set({ ...bearer('token-tech-0000000001'), 'x-apex-role': 'owner' });
    expect(del.status).toBe(403);
  });

  it('lets an owner do owner things', async () => {
    const res = await request(app()).get('/api/me').set(bearer('token-owner-000000001'));
    expect(res.body.role).toBe('owner');
  });
});

describe('Supabase auth mode (sockets)', () => {
  let server: http.Server;
  afterEach(() => new Promise<void>((r) => server.close(() => r())));

  const start = async () => {
    server = http.createServer();
    attachRealtime(server, new LockManager(), {
      corsOrigins: ['*'],
      maxConnectionsPerIp: 10,
      eventsPerSecond: 20,
      auth: authWith401(),
    });
    await new Promise<void>((r) => server.listen(0, r));
    return `http://localhost:${(server.address() as AddressInfo).port}`;
  };

  const tryConnect = (url: string, auth: object) =>
    new Promise<'connected' | 'rejected'>((resolve) => {
      const s = connect(url, { auth, transports: ['websocket'], reconnection: false });
      s.on('connect', () => (s.disconnect(), resolve('connected')));
      s.on('connect_error', () => (s.disconnect(), resolve('rejected')));
    });

  it('refuses a socket without a valid session', async () => {
    const url = await start();
    expect(await tryConnect(url, { clientId: 'client-x-000001', name: 'X', role: 'owner' })).toBe('rejected');
    expect(await tryConnect(url, { clientId: 'client-x-000001', token: 'token-forged-00000001' })).toBe('rejected');
  });

  it('accepts a socket with a valid session', async () => {
    const url = await start();
    expect(await tryConnect(url, { clientId: 'client-x-000001', token: 'token-tech-0000000001' })).toBe('connected');
  });
});

describe('Supabase token verification (HS256 with JWT secret)', () => {
  const SUPABASE_URL = 'https://example-project.supabase.co';
  const SECRET = 'test-secret-that-is-long-enough-for-hs256!';
  const verify = supabaseTokenVerifier({
    supabaseUrl: SUPABASE_URL,
    admin: createClient(SUPABASE_URL, 'service-role-not-used'),
    jwtSecret: SECRET,
  });
  const sign = (claims: Record<string, unknown>, opts: { secret?: string; exp?: string; iss?: string } = {}) =>
    new SignJWT({ role: 'authenticated', email: 'a@example.com', user_metadata: { full_name: 'Ada' }, ...claims })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('user-123')
      .setIssuer(opts.iss ?? `${SUPABASE_URL}/auth/v1`)
      .setAudience('authenticated')
      .setExpirationTime(opts.exp ?? '1h')
      .sign(new TextEncoder().encode(opts.secret ?? SECRET));

  it('accepts a valid session token', async () => {
    expect(await verify(await sign({}))).toEqual({ id: 'user-123', email: 'a@example.com', name: 'Ada' });
  });

  it('rejects a wrong signature, wrong issuer, expired token, and non-user roles', async () => {
    await expect(verify(await sign({}, { secret: 'another-secret-that-is-long-enough!!' }))).rejects.toThrow();
    await expect(verify(await sign({}, { iss: 'https://evil.example/auth/v1' }))).rejects.toThrow();
    await expect(verify(await sign({}, { exp: '-1m' }))).rejects.toThrow();
    await expect(verify(await sign({ role: 'anon' }))).rejects.toThrow();
    await expect(verify(await sign({ role: 'service_role' }))).rejects.toThrow();
    await expect(verify('not-a-jwt')).rejects.toThrow();
  });
});
