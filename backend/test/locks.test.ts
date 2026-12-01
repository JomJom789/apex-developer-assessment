import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
  ClientToServerEvents,
  Customer,
  Incident,
  LockAck,
  LockInfo,
  LockResource,
  LockTarget,
  Part,
  ServerToClientEvents,
  Unit,
} from '@apex/shared';
import { createApp } from '../src/app';
import { createDemoAuthenticator } from '../src/auth/authenticator';
import { LockManager } from '../src/realtime/lockManager';
import { mirrorLocksToSupabase } from '../src/realtime/lockMirror';
import { attachRealtime } from '../src/realtime/socket';
import { MemoryRepository } from '../src/repositories/memoryRepository';

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
type User = { clientId: string; name: string; role: 'owner' | 'dispatcher' | 'technician' };
const ALEX: User = { clientId: 'client-alex-0001', name: 'Alex Moreau', role: 'owner' };
const LUC: User = { clientId: 'client-luc-00001', name: 'Luc Fortin', role: 'owner' };
const headers = (u: User) => ({ 'x-apex-client': u.clientId, 'x-apex-user': u.name, 'x-apex-role': u.role });

/**
 * Every editable item is locked while someone edits it: others see who, cannot
 * change or delete it (423), and the lock is released when the editor saves.
 */
describe('edit locks on every item type', () => {
  let server: http.Server;
  let app: ReturnType<typeof createApp>['app'];
  let locks: LockManager;
  let alex: ClientSocket;
  let luc: ClientSocket;
  let ids: Record<Exclude<LockResource, 'work_order'>, string>;

  const acquire = (s: ClientSocket, t: LockTarget) => new Promise<LockAck>((resolve) => s.emit('lock:acquire', t, resolve));
  const nextChange = (s: ClientSocket) =>
    new Promise<LockTarget & { lock: LockInfo | null }>((resolve) => s.once('lock:changed', resolve));

  beforeEach(async () => {
    locks = new LockManager();
    server = http.createServer();
    const { notifier } = attachRealtime(server, locks, {
      corsOrigins: ['*'],
      maxConnectionsPerIp: 10,
      eventsPerSecond: 50,
      auth: createDemoAuthenticator(),
    });
    app = createApp({ repo: new MemoryRepository(), locks, notifier }).app;
    server.on('request', app);
    await new Promise<void>((r) => server.listen(0, r));
    const url = `http://localhost:${(server.address() as AddressInfo).port}`;

    const ref = (await request(app).get('/api/reference')).body as { parts: Part[]; units: Unit[]; customers: Customer[] };
    const incidents = (await request(app).get('/api/incidents?status=new')).body.items as Incident[];
    // A unit with no work history, so it can also be deleted in the delete test.
    const units = (await request(app).get('/api/units?pageSize=50')).body.items as Unit[];
    ids = { incident: incidents[0].id, part: ref.parts[0].id, unit: units[units.length - 1].id, customer: ref.customers[0].id };

    const open = (auth: User) =>
      new Promise<ClientSocket>((resolve, reject) => {
        const s: ClientSocket = connect(url, { auth, transports: ['websocket'], forceNew: true });
        s.once('connect', () => resolve(s));
        s.once('connect_error', reject);
      });
    alex = await open(ALEX);
    luc = await open(LUC);
  });

  afterEach(async () => {
    alex.disconnect();
    luc.disconnect();
    locks.stopSweeper();
    await new Promise<void>((r) => server.close(() => r()));
  });

  const cases: { resource: Exclude<LockResource, 'work_order'>; path: string; body: object }[] = [
    { resource: 'incident', path: '/api/incidents', body: { description: 'Updated by the editor' } },
    { resource: 'part', path: '/api/parts', body: { description: 'Updated by the editor' } },
    { resource: 'unit', path: '/api/units', body: { make: 'Updated' } },
    { resource: 'customer', path: '/api/customers', body: { contactName: 'Updated Contact' } },
  ];

  for (const c of cases) {
    it(`locks a ${c.resource} while it is being edited, then unlocks on save`, async () => {
      const target: LockTarget = { resource: c.resource, entityId: ids[c.resource], scope: 'details' };

      // Alex opens the edit form -> Luc gets a live badge.
      const badge = nextChange(luc);
      expect((await acquire(alex, target)).ok).toBe(true);
      expect(await badge).toMatchObject({ ...target, lock: { userName: 'Alex Moreau' } });

      // Luc cannot take the lock, change it, or delete it.
      const denied = await acquire(luc, target);
      expect(denied).toMatchObject({ ok: false, reason: 'held', heldBy: { userName: 'Alex Moreau' } });
      const blocked = await request(app).patch(`${c.path}/${target.entityId}`).set(headers(LUC)).send(c.body);
      expect(blocked.status).toBe(423);
      expect(blocked.body.error.message).toMatch(/Alex Moreau is editing/);
      expect((await request(app).delete(`${c.path}/${target.entityId}`).set(headers(LUC))).status).toBe(423);

      // Alex saves -> change stored, lock released, Luc's badge cleared.
      const cleared = nextChange(luc);
      const saved = await request(app).patch(`${c.path}/${target.entityId}`).set(headers(ALEX)).send(c.body);
      expect(saved.status).toBe(200);
      expect(await cleared).toMatchObject({ ...target, lock: null });
      expect(locks.get(target)).toBeNull();

      // Now Luc can edit.
      expect((await request(app).patch(`${c.path}/${target.entityId}`).set(headers(LUC)).send(c.body)).status).toBe(200);
    });
  }

  it('releases the lock when the editor cancels', async () => {
    const target: LockTarget = { resource: 'part', entityId: ids.part, scope: 'details' };
    const badge = nextChange(luc);
    await acquire(alex, target);
    await badge;
    const cleared = nextChange(luc);
    alex.emit('lock:release', target);
    expect(await cleared).toMatchObject({ lock: null });
    expect((await acquire(luc, target)).ok).toBe(true);
  });

  it('rejects a "parts" scope on anything but a work order', async () => {
    expect(await acquire(alex, { resource: 'incident', entityId: ids.incident, scope: 'parts' })).toMatchObject({ ok: false, reason: 'invalid' });
  });
});

describe('Supabase lock mirror', () => {
  /** Minimal stand-in for the supabase-js query builder that records writes. */
  function fakeAdmin() {
    const ops: string[] = [];
    const result = Promise.resolve({ error: null });
    const chain = (op: string) => {
      const c = {
        match: (m: Record<string, string>) => (ops.push(`${op}:${m.resource}/${m.entity_id}/${m.scope}`), result),
        gte: () => (ops.push(`${op}:all`), result),
        then: result.then.bind(result),
      };
      return c;
    };
    return {
      ops,
      client: {
        from: () => ({
          delete: () => chain('delete'),
          update: (v: { expires_at: string }) => chain(`renew(${v.expires_at ? 'expires_at' : ''})`),
          upsert: (r: { resource: string; entity_id: string; scope: string; user_name: string }) => (
            ops.push(`upsert:${r.resource}/${r.entity_id}/${r.scope} by ${r.user_name}`), result
          ),
        }),
      },
    };
  }

  it('writes lock status to edit_locks: insert on edit, extend on heartbeat, delete on save', async () => {
    const lm = new LockManager();
    const admin = fakeAdmin();
    await mirrorLocksToSupabase(lm, admin.client as never, () => {});
    const t: LockTarget = { resource: 'unit', entityId: 'u1', scope: 'details' };

    lm.acquire(t, { clientId: 'c1', userName: 'Alex Moreau', role: 'owner' });
    lm.heartbeat(t, 'c1');
    lm.release(t, 'c1');
    await new Promise((r) => setTimeout(r, 20));

    expect(admin.ops).toEqual([
      'delete:all', // stale rows from a previous run
      'upsert:unit/u1/details by Alex Moreau',
      'renew(expires_at):unit/u1/details',
      'delete:unit/u1/details',
    ]);
  });
});
