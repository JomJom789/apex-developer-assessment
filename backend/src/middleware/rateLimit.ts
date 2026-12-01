import { rateLimit, type RateLimitRequestHandler } from 'express-rate-limit';

export interface RateLimitConfig {
  windowMs: number;
  /** Requests per window per IP for all API calls. */
  max: number;
  /** Write requests (POST/PATCH/DELETE) per window per IP. */
  writeMax: number;
}

const message = (what: string) => ({
  error: { code: 'rate_limited', message: `Too many ${what}. Please slow down and try again shortly.` },
});

/**
 * Abuse / bandwidth protection. Behind Render's proxy `trust proxy` is set so
 * the real client IP is used. Standard RateLimit-* headers tell well-behaved
 * clients when to retry.
 */
export function createRateLimiters(cfg: RateLimitConfig): {
  general: RateLimitRequestHandler;
  writes: RateLimitRequestHandler;
} {
  return {
    general: rateLimit({
      windowMs: cfg.windowMs,
      limit: cfg.max,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      message: message('requests'),
    }),
    writes: rateLimit({
      windowMs: cfg.windowMs,
      limit: cfg.writeMax,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      skip: (req) => req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS',
      message: message('changes'),
    }),
  };
}
