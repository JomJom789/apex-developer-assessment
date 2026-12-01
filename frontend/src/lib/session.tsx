import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Actor } from '@apex/shared';
import { ApiError, http, setApiClientId, setDemoActor } from './api';
import { AUTH_MODE } from './config';
import { supabase } from './supabase';
import { AuthScreen, RESET_PATH, ResetPasswordScreen, SessionSplash } from '../features/auth/AuthScreens';

/**
 * Who is using the app.
 *  - supabase mode: real sign-in (email + password or Google). The role comes from the
 *    server (`GET /api/me`, backed by the `profiles` table) — never chosen in the browser.
 *  - demo mode (local, no Supabase configured): persona switcher, stored per browser TAB
 *    so two tabs can be two people for trying real-time collaboration.
 * Children only render once an actor is known, so `useSession().actor` is always set.
 */
export const PERSONAS: Actor[] = [
  { name: 'Jordan Blake', role: 'owner' },
  { name: 'Alex Moreau', role: 'dispatcher' },
  { name: 'Luc Fortin', role: 'technician' },
];

const PERSONA_KEY = 'apex.persona';
const CLIENT_KEY = 'apex.clientId';

function readStore(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeStore(key: string, value: string) {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    /* storage unavailable — identity just won't survive a reload */
  }
}

/** Stable id for this tab; identifies who holds a collaboration lock. */
function getClientId(): string {
  const existing = readStore(CLIENT_KEY);
  if (existing) return existing;
  const id = crypto.randomUUID();
  writeStore(CLIENT_KEY, id);
  return id;
}

interface SessionValue {
  mode: 'supabase' | 'demo';
  actor: Actor;
  clientId: string;
  /** Supabase user id; changes only when a different person signs in. */
  userId: string | null;
  /** Demo mode only: switch persona. */
  setActor: (a: Actor) => void;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [clientId] = useState(() => {
    const id = getClientId();
    setApiClientId(id);
    return id;
  });
  return AUTH_MODE === 'supabase' ? (
    <SupabaseSession clientId={clientId}>{children}</SupabaseSession>
  ) : (
    <DemoSession clientId={clientId}>{children}</DemoSession>
  );
}

/* --------------------------------------------------------------------- demo */

function DemoSession({ clientId, children }: { clientId: string; children: ReactNode }) {
  const [actor, setActorState] = useState<Actor>(() => {
    const a = PERSONAS.find((p) => p.name === readStore(PERSONA_KEY)) ?? PERSONAS[0];
    setDemoActor(a);
    return a;
  });

  const value = useMemo<SessionValue>(
    () => ({
      mode: 'demo',
      actor,
      clientId,
      userId: null,
      setActor: (a) => {
        setDemoActor(a); // synchronous: the very next request uses it
        writeStore(PERSONA_KEY, a.name);
        setActorState(a);
      },
      signOut: async () => {},
    }),
    [actor, clientId],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

/* ----------------------------------------------------------------- supabase */

type AuthState =
  | { status: 'loading' }
  | { status: 'signed_out' }
  | { status: 'recovery' }
  | { status: 'profile_error'; message: string }
  | { status: 'signed_in'; userId: string; actor: Actor };

function SupabaseSession({ clientId, children }: { clientId: string; children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  // undefined = not known yet (stored session still loading), null = signed out.
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [recovery, setRecovery] = useState(() => window.location.pathname === RESET_PATH);
  const [attempt, setAttempt] = useState(0);

  // Track the Supabase session (sign-in, sign-out, token refresh, recovery links).
  useEffect(() => {
    const auth = supabase!.auth;
    void auth.getSession().then(({ data }) => setUserId(data.session?.user.id ?? null));
    const { data } = auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      // Defer: never call other Supabase methods inside this callback.
      setTimeout(() => setUserId(session?.user.id ?? null), 0);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // Load the verified identity + role from the API whenever the user changes.
  useEffect(() => {
    if (userId === undefined) return;
    if (userId === null) {
      setState({ status: 'signed_out' });
      return;
    }
    if (recovery) {
      setState({ status: 'recovery' });
      return;
    }
    let cancelled = false;
    setState({ status: 'loading' });
    http
      .get<Actor>('/me')
      .then((actor) => !cancelled && setState({ status: 'signed_in', userId, actor }))
      .catch((e: unknown) => {
        if (cancelled) return;
        if (e instanceof ApiError && e.status === 401) setState({ status: 'signed_out' });
        else setState({ status: 'profile_error', message: e instanceof Error ? e.message : 'Could not load your profile.' });
      });
    return () => {
      cancelled = true;
    };
  }, [userId, recovery, attempt]);

  const signOut = useCallback(async () => {
    await supabase!.auth.signOut();
    setUserId(null);
  }, []);

  const value = useMemo<SessionValue | null>(
    () =>
      state.status === 'signed_in'
        ? { mode: 'supabase', actor: state.actor, clientId, userId: state.userId, setActor: () => {}, signOut }
        : null,
    [state, clientId, signOut],
  );

  if (state.status === 'recovery') {
    return (
      <ResetPasswordScreen
        onDone={() => {
          window.history.replaceState(null, '', '/');
          setRecovery(false);
        }}
      />
    );
  }
  if (state.status === 'signed_out') return <AuthScreen />;
  if (state.status === 'profile_error') {
    return <SessionSplash error={state.message} onRetry={() => setAttempt((n) => n + 1)} onSignOut={signOut} />;
  }
  if (!value) return <SessionSplash />;
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}
