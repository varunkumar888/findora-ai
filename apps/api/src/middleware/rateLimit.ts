import type { NextFunction, Request, Response } from 'express';

interface RateLimitOptions {
  windowMs: number;
  max: number;
  keyPrefix: string;
}

export function createRateLimiter({ windowMs, max, keyPrefix }: RateLimitOptions) {
  const hits = new Map<string, number[]>();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const cutoff = now - windowMs;
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${ip}`;

    // Periodic bounded cleanup so expired IPs cannot accumulate unbounded memory
    if (hits.size > 500) {
      for (const [k, timestamps] of hits.entries()) {
        const fresh = timestamps.filter((ts) => ts > cutoff);
        if (fresh.length === 0) {
          hits.delete(k);
        } else {
          hits.set(k, fresh);
        }
      }
    }

    const existing = (hits.get(key) ?? []).filter((ts) => ts > cutoff);

    if (existing.length >= max) {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests. Please wait briefly before trying again.',
        },
      });
      return;
    }

    existing.push(now);
    hits.set(key, existing);
    next();
  };
}
