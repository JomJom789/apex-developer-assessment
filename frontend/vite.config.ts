import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

type AppEnv = 'development' | 'production';

/**
 * ONE frontend `.env` holds both backend URLs (VITE_DEV_BACKEND_URL + VITE_PROD_BACKEND_URL).
 * Which one is baked into the build (first match wins):
 *   1. APP_ENV=development|production  (set per static site in render.yaml)
 *   2. On Render: a service name ending in "-dev" is development, otherwise production
 *   3. `vite` dev server -> development; `vite build` -> production; `--mode development` -> development
 */
function resolveAppEnv(vars: Record<string, string>, command: 'serve' | 'build', mode: string): AppEnv {
  const explicit = vars.APP_ENV?.trim().toLowerCase();
  if (explicit === 'development' || explicit === 'dev') return 'development';
  if (explicit === 'production' || explicit === 'prod') return 'production';
  if (vars.RENDER_SERVICE_NAME) return /-dev$/i.test(vars.RENDER_SERVICE_NAME) ? 'development' : 'production';
  if (command === 'serve') return 'development';
  return mode === 'development' ? 'development' : 'production';
}

export default defineConfig(({ command, mode }) => {
  // '' prefix = every variable from .env files AND the real environment (Render dashboard).
  const vars = loadEnv(mode, import.meta.dirname, '');
  const appEnv = resolveAppEnv(vars, command, mode);
  const picked = (appEnv === 'production' ? vars.VITE_PROD_BACKEND_URL : vars.VITE_DEV_BACKEND_URL) ?? '';
  // Local dev server: always same origin, so the proxy below reaches the local API.
  const backendUrl = command === 'serve' ? '' : picked.trim().replace(/\/+$/, '');

  // Supabase Auth (public URL + anon/publishable key) for the same environment.
  const p = appEnv === 'production' ? 'VITE_PROD_' : 'VITE_DEV_';
  const supabaseUrl = (vars[`${p}SUPABASE_URL`] ?? '').trim().replace(/\/+$/, '');
  const supabaseAnonKey = (vars[`${p}SUPABASE_ANON_KEY`] ?? '').trim();

  if (command === 'build') {
    console.log(`[apex] building for ${appEnv} -> backend ${backendUrl || '(same origin)'} (${p}BACKEND_URL)`);
    console.log(`[apex] sign-in: ${supabaseUrl && supabaseAnonKey ? `Supabase Auth (${supabaseUrl})` : 'DEMO personas (no Supabase configured)'}`);
    // Deployed sites are public: they must use real sign-in, never demo personas.
    if ((appEnv === 'production' || vars.RENDER) && !(supabaseUrl && supabaseAnonKey)) {
      throw new Error(`This build needs ${p}SUPABASE_URL and ${p}SUPABASE_ANON_KEY in frontend/.env`);
    }
  }

  return {
    plugins: [react(), tailwindcss()],
    define: {
      __APP_ENV__: JSON.stringify(appEnv),
      __BACKEND_URL__: JSON.stringify(backendUrl),
      __SUPABASE_URL__: JSON.stringify(supabaseUrl),
      __SUPABASE_ANON_KEY__: JSON.stringify(supabaseAnonKey),
    },
    server: {
      port: 5173,
      // Local dev: API + Socket.io run on :4000; the proxy keeps the client on relative URLs.
      proxy: {
        '/api': 'http://localhost:4000',
        '/socket.io': { target: 'http://localhost:4000', ws: true },
      },
    },
  };
});
