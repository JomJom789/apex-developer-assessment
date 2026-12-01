import { existsSync } from 'node:fs';
import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';
import type { AuthMode } from '@apex/shared';

/**
 * Environment configuration: ONE `.env` holds both environments.
 *
 *   DEV_SUPABASE_URL=...     <- read when the app runs as development
 *   PROD_SUPABASE_URL=...    <- read when the app runs as production
 *   RATE_LIMIT_WINDOW_MS=... <- no prefix: shared by both
 *
 * For every setting the app reads `<DEV|PROD>_<KEY>` first, then the plain `<KEY>`.
 *
 * Which environment am I? (first match wins)
 *   1. APP_ENV=development|production  (set per service in render.yaml)
 *   2. On Render: a service name ending in "-dev" is development, otherwise production
 *   3. NODE_ENV=production -> production
 *   4. Otherwise development (local `npm run dev`)
 *
 * Files loaded (real environment variables always win, e.g. the Render dashboard):
 *   - `.env` in the working directory (backend/ locally)
 *   - `/etc/secrets/.env` (if you upload the file to Render as a Secret File)
 * Every value is validated at startup so a misconfigured deploy fails fast.
 */
loadDotenv({ path: '.env', quiet: true });
if (existsSync('/etc/secrets/.env')) loadDotenv({ path: '/etc/secrets/.env', quiet: true });

export type AppEnv = 'development' | 'production';

function detectAppEnv(): AppEnv {
  const explicit = process.env.APP_ENV?.trim().toLowerCase();
  if (explicit === 'development' || explicit === 'dev') return 'development';
  if (explicit === 'production' || explicit === 'prod') return 'production';
  const renderName = process.env.RENDER_SERVICE_NAME;
  if (renderName) return /-dev$/i.test(renderName) ? 'development' : 'production';
  return process.env.NODE_ENV === 'production' ? 'production' : 'development';
}

const APP_ENV = detectAppEnv();
const PREFIX = APP_ENV === 'production' ? 'PROD_' : 'DEV_';

const KEYS = [
  'PORT',
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_JWT_SECRET',
  'OWNER_EMAILS',
  'DATA_SOURCE',
  'CORS_ORIGINS',
  'SERVE_CLIENT',
  'TRUST_PROXY',
  'RATE_LIMIT_WINDOW_MS',
  'RATE_LIMIT_MAX',
  'RATE_LIMIT_WRITE_MAX',
  'SOCKET_MAX_CONNECTIONS_PER_IP',
  'SOCKET_EVENTS_PER_SECOND',
] as const;

/** `<PREFIX>KEY` if it is set (non-empty), otherwise the plain `KEY`. */
function resolveRaw(): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const key of KEYS) {
    const scoped = process.env[`${PREFIX}${key}`];
    out[key] = scoped !== undefined && scoped !== '' ? scoped : process.env[key];
  }
  return out;
}

const isProd = APP_ENV === 'production';

const bool = z
  .enum(['true', 'false', ''])
  .optional()
  .transform((v) => v === 'true');

const schema = z.object({
  PORT: z.coerce.number().int().default(4000),
  SUPABASE_URL: z.url().optional().or(z.literal('')),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  /** Only for legacy HS256 projects; new projects verify with public signing keys. */
  SUPABASE_JWT_SECRET: z.string().optional(),
  /** Comma-separated emails that are always owners (must be confirmed). */
  OWNER_EMAILS: z.string().default(''),
  DATA_SOURCE: z.enum(['memory', 'supabase', '']).optional(),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  SERVE_CLIENT: bool,
  TRUST_PROXY: z.coerce.number().int().min(0).default(isProd ? 1 : 0),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(isProd ? 300 : 2000),
  RATE_LIMIT_WRITE_MAX: z.coerce.number().int().positive().default(isProd ? 60 : 500),
  SOCKET_MAX_CONNECTIONS_PER_IP: z.coerce.number().int().positive().default(20),
  SOCKET_EVENTS_PER_SECOND: z.coerce.number().int().positive().default(10),
});

export type DataSource = 'memory' | 'supabase';

function readEnv() {
  const parsed = schema.safeParse(resolveRaw());
  if (!parsed.success) {
    throw new Error(
      `Invalid ${APP_ENV} environment (${PREFIX}* keys): ${parsed.error.issues.map((i) => `${PREFIX}${i.path.join('.')}: ${i.message}`).join('; ')}`,
    );
  }
  const e = parsed.data;
  const supabaseUrl = e.SUPABASE_URL || null;
  const supabaseServiceRoleKey = e.SUPABASE_SERVICE_ROLE_KEY?.trim() || null;
  const dataSource: DataSource =
    e.DATA_SOURCE === 'memory' || e.DATA_SOURCE === 'supabase'
      ? e.DATA_SOURCE
      : supabaseUrl && supabaseServiceRoleKey
        ? 'supabase'
        : 'memory';
  if (dataSource === 'supabase' && (!supabaseUrl || !supabaseServiceRoleKey)) {
    throw new Error(`DATA_SOURCE=supabase requires ${PREFIX}SUPABASE_URL and ${PREFIX}SUPABASE_SERVICE_ROLE_KEY`);
  }

  // Sign-in: Supabase Auth whenever a project is configured; demo personas only locally.
  const authMode: AuthMode = supabaseUrl ? 'supabase' : 'demo';
  if (authMode === 'supabase' && !supabaseServiceRoleKey) {
    throw new Error(`${PREFIX}SUPABASE_URL is set: ${PREFIX}SUPABASE_SERVICE_ROLE_KEY is required to read user roles`);
  }
  // Demo personas let anyone pick "owner": never allow them on a deployed (public) server.
  if (authMode === 'demo' && (isProd || process.env.RENDER)) {
    throw new Error(`Deployed servers require Supabase Auth: set ${PREFIX}SUPABASE_URL and ${PREFIX}SUPABASE_SERVICE_ROLE_KEY`);
  }

  return {
    nodeEnv: APP_ENV,
    appEnv: APP_ENV,
    port: e.PORT,
    dataSource,
    supabaseUrl,
    supabaseServiceRoleKey,
    supabaseJwtSecret: e.SUPABASE_JWT_SECRET?.trim() || null,
    authMode,
    ownerEmails: e.OWNER_EMAILS.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
    corsOrigins: e.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
    serveClient: e.SERVE_CLIENT,
    trustProxy: e.TRUST_PROXY,
    rateLimit: { windowMs: e.RATE_LIMIT_WINDOW_MS, max: e.RATE_LIMIT_MAX, writeMax: e.RATE_LIMIT_WRITE_MAX },
    socket: { maxConnectionsPerIp: e.SOCKET_MAX_CONNECTIONS_PER_IP, eventsPerSecond: e.SOCKET_EVENTS_PER_SECOND },
  };
}

export type Env = ReturnType<typeof readEnv>;
export const env = readEnv();
