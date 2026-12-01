import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import type {
  ClientToServerEvents,
  DataChangedEvent,
  LockAck,
  LockInfo,
  LockTarget,
  ServerToClientEvents,
} from '@apex/shared';
import { SOCKET_URL } from '../lib/config';
import { getAccessToken } from '../lib/supabase';
import { useSession } from '../lib/session';

type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
export type ConnectionState = 'connecting' | 'live' | 'offline';

interface RealtimeValue {
  status: ConnectionState;
  /** All active locks, keyed by lockKey(target). */
  locks: Map<string, LockInfo>;
  acquire: (t: LockTarget) => Promise<LockAck>;
  release: (t: LockTarget) => void;
  heartbeat: (t: LockTarget) => void;
  /** Last change made by someone else (for subtle "updated live" hints). */
  lastRemoteChange: DataChangedEvent | null;
}

const RealtimeContext = createContext<RealtimeValue | null>(null);
export const lockKey = (t: LockTarget) => `${t.resource}:${t.entityId}:${t.scope}`;

/**
 * Socket.io connection for the whole app:
 *  - `data:changed` -> refetch affected queries so every screen stays live
 *  - `locks:*`      -> who is editing which work order section
 * Reconnects with the new identity when the user (or demo persona) changes.
 */
export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { actor, clientId, mode, userId } = useSession();
  const qc = useQueryClient();
  const socketRef = useRef<AppSocket | null>(null);
  const [status, setStatus] = useState<ConnectionState>('connecting');
  const [locks, setLocks] = useState<Map<string, LockInfo>>(new Map());
  const [lastRemoteChange, setLastRemoteChange] = useState<DataChangedEvent | null>(null);

  useEffect(() => {
    const socket: AppSocket = io(SOCKET_URL, {
      // Called on every (re)connect, so a refreshed session token is always used.
      auth: (cb) => {
        if (mode === 'demo') return cb({ clientId, name: actor.name, role: actor.role });
        void getAccessToken().then((token) => cb({ clientId, token: token ?? undefined }));
      },
      transports: ['websocket', 'polling'],
      reconnectionDelayMax: 10_000,
    });
    socketRef.current = socket;
    setStatus('connecting');

    socket.on('connect', () => setStatus('live'));
    socket.on('disconnect', () => setStatus('offline'));
    socket.on('connect_error', () => setStatus('offline'));

    socket.on('locks:snapshot', (all) => setLocks(new Map(all.map((l) => [lockKey(l), l]))));
    socket.on('lock:changed', ({ lock, ...target }) =>
      setLocks((prev) => {
        const next = new Map(prev);
        if (lock) next.set(lockKey(target), lock);
        else next.delete(lockKey(target));
        return next;
      }),
    );
    // Lost connection: the server drops our locks, and others' badges may be stale.
    socket.on('disconnect', () => setLocks(new Map()));

    socket.on('data:changed', (e) => {
      // Our own mutations already refreshed; only react to other people's changes.
      if (e.clientId === clientId) return;
      setLastRemoteChange(e);
      qc.invalidateQueries();
    });

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [actor.name, actor.role, clientId, mode, userId, qc]);

  const acquire = useCallback(
    (t: LockTarget) =>
      new Promise<LockAck>((resolve) => {
        const s = socketRef.current;
        if (!s?.connected) return resolve({ ok: false, reason: 'invalid' });
        s.timeout(5000).emit('lock:acquire', t, (err: Error | null, ack: LockAck) =>
          resolve(err ? { ok: false, reason: 'invalid' } : ack),
        );
      }),
    [],
  );
  const release = useCallback((t: LockTarget) => {
    socketRef.current?.emit('lock:release', t);
  }, []);
  const heartbeat = useCallback((t: LockTarget) => {
    socketRef.current?.emit('lock:heartbeat', t);
  }, []);

  const value = useMemo(
    () => ({ status, locks, acquire, release, heartbeat, lastRemoteChange }),
    [status, locks, acquire, release, heartbeat, lastRemoteChange],
  );
  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export function useRealtime(): RealtimeValue {
  const ctx = useContext(RealtimeContext);
  if (!ctx) throw new Error('useRealtime must be used inside RealtimeProvider');
  return ctx;
}
