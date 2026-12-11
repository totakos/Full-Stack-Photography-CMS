import crypto from 'node:crypto';
import type { Request, RequestHandler } from 'express';
import { env } from '../config/env';
import { ApiError } from './errorHandler';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const CSRF_HEADER = 'x-csrf-token';

function rawSessionToken(req: Request): string {
  return (req.cookies?.[env.cookieName] as string | undefined) ?? '';
}

function csrfTokenForSession(sessionToken: string): string {
  return crypto
    .createHmac('sha256', env.csrfSecret)
    .update(`${env.cookieName}:${sessionToken}`)
    .digest('hex');
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export const issueAdminCsrfToken: RequestHandler = (req, res) => {
  const sessionToken = rawSessionToken(req);
  if (!sessionToken) throw new ApiError(401, 'Authentication required.');

  res.setHeader('Cache-Control', 'no-store');
  res.json({ csrfToken: csrfTokenForSession(sessionToken) });
};

export const requireAdminCsrf: RequestHandler = (req, _res, next) => {
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }

  const sessionToken = rawSessionToken(req);
  const provided = req.get(CSRF_HEADER) ?? '';
  if (!sessionToken || !provided) {
    throw new ApiError(403, 'CSRF token is required.');
  }

  const expected = csrfTokenForSession(sessionToken);
  if (!safeEqual(provided, expected)) {
    console.warn(`[csrf] rejected ${req.method} ${req.path} from ip=${req.ip ?? 'unknown'}`);
    throw new ApiError(403, 'Invalid CSRF token.');
  }

  next();
};
