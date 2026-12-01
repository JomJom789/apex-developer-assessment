import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { Actor } from '@apex/shared';
import type { Authenticator } from '../auth/authenticator';

const CLIENT_ID = /^[A-Za-z0-9-]{8,64}$/;
/** Routes that work without signing in (Render's health check). */
const PUBLIC_PATHS = new Set(['/health']);

export function bearerToken(header: string | undefined): string | null {
  const m = /^Bearer\s+(\S{10,4096})$/i.exec(header ?? '');
  return m ? m[1] : null;
}

/**
 * Identifies the caller for every /api request.
 *  - supabase mode: `Authorization: Bearer <access token>` is required (401 otherwise);
 *    the role is loaded server-side and cannot be chosen by the client.
 *  - demo mode (local only): persona from X-Apex-User / X-Apex-Role.
 * X-Apex-Client is a per-browser-tab id used for collaboration locks.
 */
export function authMiddleware(auth: Authenticator): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const clientId = req.header('x-apex-client') ?? '';
    res.locals.clientId = CLIENT_ID.test(clientId) ? clientId : null;
    if (PUBLIC_PATHS.has(req.path)) return next();

    auth
      .authenticate({
        token: bearerToken(req.header('authorization')),
        demo: { name: req.header('x-apex-user'), role: req.header('x-apex-role') },
      })
      .then((actor) => {
        res.locals.actor = actor;
        next();
      })
      .catch(next);
  };
}

export const actorOf = (res: Response): Actor => res.locals.actor as Actor;
export const clientIdOf = (res: Response): string | null => (res.locals.clientId as string | null) ?? null;
