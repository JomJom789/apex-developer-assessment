import path from 'node:path';
import { fileURLToPath } from 'node:url';
import compression from 'compression';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import type { ControllerDeps } from './controllers/context';
import { createDemoAuthenticator, type Authenticator } from './auth/authenticator';
import { authMiddleware } from './middleware/actor';
import { errorHandler, notFound } from './middleware/errorHandler';
import { createRateLimiters, type RateLimitConfig } from './middleware/rateLimit';
import { LockManager } from './realtime/lockManager';
import { noopNotifier, type Notifier } from './realtime/notifier';
import type { Repository } from './repositories';
import { apiRoutes } from './routes';
import { createServices } from './services';

export interface AppOptions {
  repo: Repository;
  notifier?: Notifier;
  locks?: LockManager;
  corsOrigins?: string[];
  /** Serve the built React app from frontend/dist (single-service deploy). */
  serveClient?: boolean;
  /** Number of proxies in front of the app (Render = 1) so rate limits see real IPs. */
  trustProxy?: number;
  /** Omit to disable rate limiting (tests). */
  rateLimit?: RateLimitConfig;
  /** How callers are identified. Defaults to demo personas (local/tests only). */
  auth?: Authenticator;
}

export function createApp(opts: AppOptions) {
  const { repo, corsOrigins = [], serveClient = false } = opts;
  const auth = opts.auth ?? createDemoAuthenticator();
  const deps: ControllerDeps = {
    services: createServices(repo),
    notifier: opts.notifier ?? noopNotifier,
    locks: opts.locks ?? new LockManager(),
    authMode: auth.mode,
  };

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', opts.trustProxy ?? 0);
  app.set('query parser', 'simple'); // no nested objects/arrays from query strings

  /* ---------- Security & bandwidth middleware ---------- */
  app.use(helmet({ contentSecurityPolicy: serveClient ? undefined : false }));
  app.use(compression()); // gzip JSON responses
  if (corsOrigins.length) {
    app.use(
      cors({
        origin: corsOrigins,
        methods: ['GET', 'POST', 'PATCH', 'DELETE'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-Apex-User', 'X-Apex-Role', 'X-Apex-Client'],
        maxAge: 600,
      }),
    );
  }
  app.use(express.json({ limit: '100kb' }));

  if (opts.rateLimit) {
    const limiters = createRateLimiters(opts.rateLimit);
    app.use('/api', limiters.general, limiters.writes);
  }

  /* ---------- API ---------- */
  app.use('/api', authMiddleware(auth), apiRoutes(deps));
  app.use('/api', notFound);

  if (serveClient) {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const dist = path.resolve(here, '../../frontend/dist');
    app.use(express.static(dist, { maxAge: '1h', index: false }));
    app.get(/^(?!\/api|\/socket\.io).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  app.use(errorHandler);
  return { app, deps };
}
