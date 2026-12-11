import type { CookieOptions, Response } from 'express';
import { z } from 'zod';
import { env } from '../config/env';
import { ApiError, asyncHandler } from '../middleware/errorHandler';
import * as authService from '../services/auth.service';

// ---- cookie helpers -------------------------------------------------------

function sessionCookieOptions(maxAgeMs: number): CookieOptions {
  return {
    httpOnly: true,
    secure: env.isProduction, // HTTPS-only in production
    sameSite: 'lax',
    path: '/',
    maxAge: maxAgeMs,
  };
}

function setSessionCookie(res: Response, rawToken: string, expiresAt: Date): void {
  const maxAgeMs = Math.max(0, expiresAt.getTime() - Date.now());
  res.cookie(env.cookieName, rawToken, sessionCookieOptions(maxAgeMs));
}

function clearSessionCookie(res: Response): void {
  // Options (minus maxAge) must match those used when setting the cookie.
  res.clearCookie(env.cookieName, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: 'lax',
    path: '/',
  });
}

// ---- validation -----------------------------------------------------------

const triggerSchema = z.object({ phrase: z.string().min(1).max(500) });
const verifyQuerySchema = z.object({ token: z.string().min(16).max(256) });

// ---- POST /api/auth/admin-trigger -----------------------------------------

export const adminTrigger = asyncHandler(async (req, res) => {
  const parsed = triggerSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new ApiError(400, 'A trigger phrase is required.');
  }

  // Fire the flow but always respond generically: never reveal whether the
  // phrase was correct (anti-enumeration). Rate limiting backs this up.
  await authService.requestAdminMagicLink(parsed.data.phrase, req.ip);

  res.status(202).json({
    status: 'ok',
    message: 'If the phrase is correct, a login link has been sent to the admin email.',
  });
});

// ---- GET /api/auth/magic-link/verify?token=... -----------------------------

export const verifyMagicLink = asyncHandler(async (req, res) => {
  const parsed = verifyQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    throw new ApiError(400, 'A valid token is required.');
  }

  const session = await authService.verifyMagicLink(parsed.data.token, req.ip);
  setSessionCookie(res, session.rawSessionToken, session.expiresAt);

  // If a redirect URL is configured (e.g. the admin dashboard), send the
  // browser there; otherwise return JSON (handy for curl/testing).
  if (env.adminLoginRedirectUrl) {
    res.redirect(302, env.adminLoginRedirectUrl);
    return;
  }

  res.json({ status: 'ok', message: 'Admin session established.', admin: session.admin });
});

// ---- GET /api/auth/me ------------------------------------------------------

export const me = asyncHandler(async (req, res) => {
  res.json({ admin: req.admin });
});

// ---- POST /api/auth/logout -------------------------------------------------

export const logout = asyncHandler(async (req, res) => {
  const rawSessionToken = req.cookies?.[env.cookieName] as string | undefined;
  if (rawSessionToken) {
    await authService.revokeSession(rawSessionToken);
  }
  clearSessionCookie(res);
  res.json({ status: 'ok', message: 'Logged out.' });
});
