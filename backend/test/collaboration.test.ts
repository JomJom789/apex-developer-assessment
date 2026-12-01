import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
  ClientToServerEvents,
  LockAck,
  LockInfo,
  LockScope,
  Part,
  ServerToClientEvents,
  WorkOrder,
} from '@apex/shared';
import { createApp } from '../src/app';
import { createDemoAuthenticator } from '../src/auth/authenticator';
import { LockManager } from '../src/realtime/lockManager';
import { attachRealtime } from '../src/realtime/socket';
import { MemoryRepository } from '../src/repositories/memoryRepository';

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/**
 * Two users working on the same work order at the same time:
 * Alex edits the details while Luc adds part items.
 */
describe('real-time collaboration on a work order', () => {
  let server: http.Server;
  let url: string;
  let app: ReturnType<typeof createApp>['app'];
  let locks: LockManager;
  let alex: ClientSocket;
  let luc: ClientSocket;
  let wo: WorkOrder;
  let lamp: Part;

  type User = { clientId: string; name: string; role: 'owner' | 'dispatcher' | 'technician' };
  const ALEX: User = { clientId: 'client-alex-0001', name: 'Alex Moreau', role: 'dispatcher' };
  const LUC: User = { clientId: 'client-luc-00001', name: 'Luc Fortin', role: 'technician' };
  const headers = (u: User) => ({ 'x-apex-client': u.clientId, 'x-apex-user': u.name, 'x-apex-role': u.role });

  const acquire = (s: ClientSocket, scope: LockScope) =>
    new Promise<LockAck>((resolve) => s.emit('lock:acquire', { resource: 'work_order', entityId: wo.id, scope }, resolve));
  const nextLockChange = (s: ClientSocket) =>
    new Promise<{ scope: LockScope; lock: LockInfo | null }>((resolve) => s.once('lock:changed', resolve));

  beforeEach(async () => {
    locks = new LockManager();
    server = http.createServer();
    const { notifier } = attachRealtime(server, locks, {
      corsOrigins: ['*'],
      maxConnectionsPerIp: 10,
      eventsPerSecond: 20,
      auth: createDemoAuthenticator(),
    });
    app = createApp({ repo: new MemoryRepository(), locks, notifier }).app;
    server.on('request', app);
    await new Promise<void>((r) => server.listen(0, r));
    url = `http://localhost:${(server.address() as AddressInfo).port}`;

    const list = await request(app).get('/api/work-orders?status=in_progress');
    wo = list.body.items[0];
    lamp = (await request(app).get('/api/reference')).body.parts.find((p: Part) => p.partNumber === 'ELC-LED-STT');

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
    alex?.disconnect();
    luc?.disconnect();
    locks.stopSweeper();
    await new Promise((r) => server.close(r));
  });

  it('locks details and parts independently and enforces them on the API', async () => {
    // Alex starts editing details -> Luc sees a "being edited" badge.
    const lucSeesBadge = nextLockChange(luc);
    expect(await acquire(alex, 'details')).toMatchObject({ ok: true });
    const badge = await lucSeesBadge;
    expect(badge).toMatchObject({ scope: 'details', lock: { userName: 'Alex Moreau' } });

    // Luc cannot take the details…
    const denied = await acquire(luc, 'details');
    expect(denied).toMatchObject({ ok: false, reason: 'held', heldBy: { userName: 'Alex Moreau' } });
    const blocked = await request(app).patch(`/api/work-orders/${wo.id}`).set(headers(LUC)).send({ bay: 'Bay 9' });
    expect(blocked.status).toBe(423);
    expect(blocked.body.error.message).toMatch(/Alex Moreau is editing the details/);

    // …but can work on part items at the same time.
    expect(await acquire(luc, 'parts')).toMatchObject({ ok: true });
    const added = await request(app)
      .post(`/api/work-orders/${wo.id}/parts`)
      .set(headers(LUC))
      .send({ partId: lamp.id, description: lamp.description, quantity: 1, unitPrice: lamp.unitPrice });
    expect(added.status).toBe(201);

    // Alex can't touch the parts Luc is editing.
    const alexParts = await request(app)
      .post(`/api/work-orders/${wo.id}/parts`)
      .set(headers(ALEX))
      .send({ description: 'Shop supplies', quantity: 1, unitPrice: 5 });
    expect(alexParts.status).toBe(423);

    // Alex saves details -> lock released automatically -> Luc's badge clears.
    const cleared = nextLockChange(luc);
    const saved = await request(app).patch(`/api/work-orders/${wo.id}`).set(headers(ALEX)).send({ laborHours: 2, complaint: 'Lights intermittent — rewired 7-way' });
    expect(saved.status).toBe(200);
    expect(await cleared).toMatchObject({ scope: 'details', lock: null });
    expect(locks.get({ resource: 'work_order', entityId: wo.id, scope: 'details' })).toBeNull();

    // Both changes landed in their own tables, linked to the same work order.
    const final: WorkOrder = (await request(app).get(`/api/work-orders/${wo.id}`)).body;
    expect(final.laborHours).toBe(2);
    expect(final.parts.some((p) => p.id === added.body.id && p.addedBy === 'Luc Fortin')).toBe(true);
  });

  it('releases a user’s locks when they disconnect', async () => {
    await acquire(luc, 'parts');
    const cleared = nextLockChange(alex);
    luc.disconnect();
    expect(await cleared).toMatchObject({ scope: 'parts', lock: null });
  });

  it('rejects invalid handshakes', async () => {
    const bad = connect(url, { auth: { clientId: 'x', name: '', role: 'admin' }, transports: ['websocket'], forceNew: true });
    const err = await new Promise<Error>((resolve) => bad.once('connect_error', resolve));
    expect(err.message).toMatch(/Invalid handshake/);
    bad.disconnect();
  });
});

describe('LockManager', () => {
  it('expires locks without a heartbeat', () => {
    let now = 0;
    const lm = new LockManager(1000, () => now);
    lm.acquire({ resource: 'work_order', entityId: 'wo1', scope: 'details' }, { clientId: 'a', userName: 'A', role: 'owner' });
    now = 900;
    expect(lm.heartbeat({ resource: 'work_order', entityId: 'wo1', scope: 'details' }, 'a')).toBe(true);
    now = 1800;
    expect(lm.get({ resource: 'work_order', entityId: 'wo1', scope: 'details' })).not.toBeNull();
    now = 2000;
    expect(lm.get({ resource: 'work_order', entityId: 'wo1', scope: 'details' })).toBeNull();
  });
});
