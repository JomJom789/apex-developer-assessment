/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_DEV_BACKEND_URL?: string;
  readonly VITE_PROD_BACKEND_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** Injected by vite.config.ts: which environment this build is for. */
declare const __APP_ENV__: 'development' | 'production';
/** Injected by vite.config.ts: the backend origin for that environment ('' = same origin). */
declare const __BACKEND_URL__: string;
/** Injected by vite.config.ts: Supabase project URL ('' = demo mode, no sign-in). */
declare const __SUPABASE_URL__: string;
/** Injected by vite.config.ts: Supabase anon/publishable key (public by design). */
declare const __SUPABASE_ANON_KEY__: string;
