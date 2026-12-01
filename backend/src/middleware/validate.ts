import type { NextFunction, Request, Response } from 'express';
import type { ZodType } from 'zod';

interface Schemas {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

export interface Validated<B = unknown, Q = unknown, P = unknown> {
  body: B;
  query: Q;
  params: P;
}

/**
 * Validates request body / query / params with zod before the controller runs.
 * Unknown keys are stripped by the schemas, so only whitelisted fields ever
 * reach the services. Parsed values are stored in res.locals.input.
 * ZodErrors are turned into 400 responses by the error handler.
 */
export function validate(schemas: Schemas) {
  return (req: Request, res: Response, next: NextFunction) => {
    res.locals.input = {
      body: schemas.body ? schemas.body.parse(req.body ?? {}) : req.body,
      query: schemas.query ? schemas.query.parse(req.query) : req.query,
      params: schemas.params ? schemas.params.parse(req.params) : req.params,
    } satisfies Validated;
    next();
  };
}

export const input = <B = unknown, Q = unknown, P = unknown>(res: Response) =>
  res.locals.input as Validated<B, Q, P>;
