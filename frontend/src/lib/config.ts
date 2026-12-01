/**
 * Backend URL per environment. Chosen at build time in vite.config.ts from ONE `.env`
 * holding both VITE_DEV_BACKEND_URL and VITE_PROD_BACKEND_URL (see APP_ENV there).
 * Empty means "same origin": the Vite dev proxy locally, or SERVE_CLIENT=true.
 */
export const APP_ENV: 'development' | 'production' = __APP_ENV__;

export const BACKEND_URL = __BACKEND_URL__;
export const API_BASE = `${BACKEND_URL}/api`;
/** Socket.io connects to the backend origin (or the current origin). */
export const SOCKET_URL = BACKEND_URL || undefined;

/** Supabase Auth settings for this environment. Empty = local demo mode (personas). */
export const SUPABASE_URL = __SUPABASE_URL__;
export const SUPABASE_ANON_KEY = __SUPABASE_ANON_KEY__;
export const AUTH_MODE: 'supabase' | 'demo' = SUPABASE_URL && SUPABASE_ANON_KEY ? 'supabase' : 'demo';
