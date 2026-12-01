import http from 'node:http';
import { createClient } from '@supabase/supabase-js';
import { createApp } from './app';
import { createDemoAuthenticator, createSupabaseAuthenticator } from './auth/authenticator';
import { env } from './config/env';
import { LockManager } from './realtime/lockManager';
import type { Notifier } from './realtime/notifier';
import { mirrorLocksToSupabase } from './realtime/lockMirror';
import { attachRealtime } from './realtime/socket';
import { createRepository } from './repositories';

const repo = createRepository(env);
const locks = new LockManager();
// Show who is editing what in Supabase too (public.edit_locks).
if (env.supabaseUrl && env.supabaseServiceRoleKey) {
  void mirrorLocksToSupabase(
    locks,
    createClient(env.supabaseUrl, env.supabaseServiceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } }),
  );
}
const auth =
  env.authMode === 'supabase'
    ? createSupabaseAuthenticator({
        supabaseUrl: env.supabaseUrl!,
        serviceRoleKey: env.supabaseServiceRoleKey!,
        jwtSecret: env.supabaseJwtSecret,
        ownerEmails: env.ownerEmails,
      })
    : createDemoAuthenticator();

// Socket.io and Express share one HTTP server (one Render web service, one port).
const server = http.createServer();
const { notifier } = attachRealtime(server, locks, { corsOrigins: env.corsOrigins, ...env.socket, auth });

const { app } = createApp({
  repo,
  locks,
  notifier: notifier satisfies Notifier,
  corsOrigins: env.corsOrigins,
  serveClient: env.serveClient,
  trustProxy: env.trustProxy,
  rateLimit: env.rateLimit,
  auth,
});
server.on('request', app);

server.listen(env.port, () => {
  console.log(`[${env.nodeEnv}] Apex Command Centre API on http://localhost:${env.port}/api`);
  console.log(
    repo.kind === 'memory'
      ? 'Data source: in-memory demo data (resets on restart). Set DEV_SUPABASE_URL + DEV_SUPABASE_SERVICE_ROLE_KEY to persist.'
      : 'Data source: Supabase',
  );
  console.log(
    auth.mode === 'supabase'
      ? 'Sign-in: Supabase Auth (every API call and socket needs a valid session)'
      : 'Sign-in: DEMO personas (local only - set DEV_SUPABASE_URL to require real sign-in)',
  );
});

const shutdown = () => server.close(() => process.exit(0));
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
