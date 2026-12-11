import rateLimit from 'express-rate-limit';
import { env } from '../config/env';

/**
 * Basic IP-based rate limiter applied to the API.
 * Window and max requests are configured via environment variables.
 */
export const rateLimiter = rateLimit({
  windowMs: env.rateLimitWindowMs,
  max: env.rateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      message: 'Too many requests, please try again later.',
      status: 429,
    },
  },
});

const strongMessage = {
  error: {
    message: 'Too many attempts, please try again later.',
    status: 429,
  },
};

/**
 * Strong limiter for POST /api/auth/admin-trigger — protects the secret phrase
 * against brute force. A handful of attempts per IP per 15 minutes.
 */
export const adminTriggerLimiter = rateLimit({
  windowMs: env.authTriggerRateLimitWindowMs,
  max: env.authTriggerRateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: strongMessage,
});

/**
 * Strong limiter for GET /api/auth/magic-link/verify — protects against token
 * guessing. Tokens are 256-bit, but we cap attempts anyway.
 */
export const magicVerifyLimiter = rateLimit({
  windowMs: env.magicVerifyRateLimitWindowMs,
  max: env.magicVerifyRateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: strongMessage,
});

/**
 * Limiter for POST /api/public/contact — prevents spam and brute-forcing the
 * hidden admin trigger phrase through the public form.
 */
export const contactLimiter = rateLimit({
  windowMs: env.contactRateLimitWindowMs,
  max: env.contactRateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: strongMessage,
});

/**
 * Tighter limiter for admin uploads. It runs before multer so large/repeated
 * uploads are rejected without spending memory parsing multipart bodies.
 */
export const uploadLimiter = rateLimit({
  windowMs: env.uploadRateLimitWindowMs,
  max: env.uploadRateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: strongMessage,
});
