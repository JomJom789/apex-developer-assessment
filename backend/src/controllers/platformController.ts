import type { Request, Response } from 'express';
import type { IssueType } from '@apex/shared';
import { actorOf } from '../middleware/actor';
import { input } from '../middleware/validate';
import type { ControllerDeps } from './context';

/** Cross-app endpoints: health, reference data, dashboard, search, activity, timeline, AI. */
export function platformController(deps: ControllerDeps) {
  const s = deps.services;
  return {
    health: (_req: Request, res: Response) => {
      res.json({ ok: true, dataSource: s.repo.kind, authMode: deps.authMode, time: new Date().toISOString() });
    },
    me: (_req: Request, res: Response) => {
      res.json(actorOf(res));
    },
    reference: async (_req: Request, res: Response) => {
      res.json(await s.platform.reference());
    },
    dashboard: async (_req: Request, res: Response) => {
      res.json(await s.dashboard.summary(actorOf(res)));
    },
    search: async (_req: Request, res: Response) => {
      res.json(await s.platform.search(input<unknown, { q: string }>(res).query.q));
    },
    activity: async (_req: Request, res: Response) => {
      res.json(await s.activity.list(input<unknown, { limit: number; unitId?: string }>(res).query));
    },
    timeline: async (_req: Request, res: Response) => {
      res.json(await s.platform.unitTimeline(input<unknown, unknown, { id: string }>(res).params.id));
    },
    locks: (_req: Request, res: Response) => {
      res.json(deps.locks.snapshot());
    },
    briefing: async (_req: Request, res: Response) => {
      res.json(await s.ai.briefing(actorOf(res)));
    },
    suggestJob: async (_req: Request, res: Response) => {
      res.json(await s.ai.suggestJob(input<unknown, { issueType: IssueType }>(res).query.issueType));
    },
    suggestJobForRailAlert: async (_req: Request, res: Response) => {
      const alert = await s.repo.getRailAlert(input<unknown, unknown, { id: string }>(res).params.id);
      res.json(alert ? await s.ai.suggestJobForRailAlert(alert.type) : null);
    },
  };
}
