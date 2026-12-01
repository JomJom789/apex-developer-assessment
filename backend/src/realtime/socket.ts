import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { z } from 'zod';
import {
  lockTargetSchema,
  type Actor,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '@apex/shared';
import type { Authenticator } from '../auth/authenticator';
import type { LockManager } from './lockManager';
import type { Notifier } from './notifier';

interface SocketData {
  auth: { clientId: string; actor: Actor };
}

const authSchema = z.object({
  clientId: z.string().min(8).max(64).regex(/^[A-Za-z0-9-]+$/),
  token: z.string().max(4096).optional(),
  name: z.string().trim().max(80).optional(),
  role: z.string().max(20).optional(),
});

const lockPayload = lockTargetSchema;

export interface RealtimeOptions {
  corsOrigins: string[];
  maxConnectionsPerIp: number;
  /** Max client events per socket per second (token bucket). */
  eventsPerSecond: number;
  /** Same authenticator as the HTTP API: sockets need a valid session too. */
  auth: Authenticator;
}

/**
 * Socket.io server: broadcasts data changes and manages collaborative locks.
 * Abuse protection: validated handshake, max connections per IP, per-socket
 * event rate limiting, small max payload, and server-side lock ownership.
 */
export function attachRealtime(httpServer: HttpServer, locks: LockManager, opts: RealtimeOptions) {
  const io = new Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>(httpServer, {
    cors: { origin: opts.corsOrigins, credentials: false },
    maxHttpBufferSize: 10_000, // bytes — our events are tiny
    pingInterval: 20_000,
    pingTimeout: 20_000,
  });

  const connectionsByIp = new Map<string, number>();

  io.use((socket, next) => {
    const ip = socket.handshake.address;
    if ((connectionsByIp.get(ip) ?? 0) >= opts.maxConnectionsPerIp) {
      return next(new Error('Too many connections from this address'));
    }
    const parsed = authSchema.safeParse(socket.handshake.auth);
    if (!parsed.success) return next(new Error('Invalid handshake'));
    const { clientId, token, name, role } = parsed.data;
    opts.auth
      .authenticate({ token, demo: { name, role } })
      .then((actor) => {
        socket.data.auth = { clientId, actor };
        next();
      })
      .catch(() => next(new Error('unauthorized')));
  });

  // Relay lock changes (acquire, release, expiry) to everyone.
  locks.onChange((e) => io.emit('lock:changed', e));
  locks.startSweeper();

  io.on('connection', (socket) => {
    const ip = socket.handshake.address;
    connectionsByIp.set(ip, (connectionsByIp.get(ip) ?? 0) + 1);
    const { auth } = socket.data;

    // Simple token bucket per socket.
    let tokens = opts.eventsPerSecond;
    const refill = setInterval(() => (tokens = opts.eventsPerSecond), 1000);
    const allow = () => tokens-- > 0;

    socket.emit('locks:snapshot', locks.snapshot());

    socket.on('lock:acquire', (payload, ack) => {
      if (typeof ack !== 'function') return;
      if (!allow()) return ack({ ok: false, reason: 'rate_limited' });
      const p = lockPayload.safeParse(payload);
      if (!p.success) return ack({ ok: false, reason: 'invalid' });
      const res = locks.acquire(p.data, {
        clientId: auth.clientId,
        userId: auth.actor.id,
        userName: auth.actor.name,
        role: auth.actor.role,
      });
      ack(res.ok ? res : { ok: false, reason: 'held', heldBy: res.heldBy });
    });

    socket.on('lock:heartbeat', (payload) => {
      if (!allow()) return;
      const p = lockPayload.safeParse(payload);
      if (p.success) locks.heartbeat(p.data, auth.clientId);
    });

    socket.on('lock:release', (payload) => {
      if (!allow()) return;
      const p = lockPayload.safeParse(payload);
      if (p.success) locks.release(p.data, auth.clientId);
    });

    socket.on('disconnect', () => {
      clearInterval(refill);
      const n = (connectionsByIp.get(ip) ?? 1) - 1;
      if (n <= 0) connectionsByIp.delete(ip);
      else connectionsByIp.set(ip, n);
      // Only drop locks if this client has no other live socket (e.g. quick reconnect).
      const stillConnected = [...io.sockets.sockets.values()].some(
        (s) => s.id !== socket.id && s.data.auth?.clientId === auth.clientId,
      );
      if (!stillConnected) locks.releaseClient(auth.clientId);
    });
  });

  const notifier: Notifier = {
    dataChanged: (e) => io.emit('data:changed', e),
  };
  return { io, notifier };
}
