import type { CorsOptions } from 'cors';
import { env } from './env';

/**
 * CORS configuration driven by the CORS_ORIGINS allowlist.
 *
 * - Requests with no Origin header (curl, server-to-server, same-origin) pass.
 * - If the allowlist is empty, all origins are allowed in development only.
 * - In production, CORS_ORIGINS must be explicit; credentialed wildcard CORS is
 *   intentionally not allowed.
 * - Otherwise only origins present in the allowlist are permitted.
 */
export const corsOptions: CorsOptions = {
  origin(origin, callback) {
    if (!origin) {
      callback(null, true);
      return;
    }

    if (env.corsOrigins.length === 0) {
      if (env.isProduction) {
        callback(new Error('CORS_ORIGINS must be configured in production'));
        return;
      }
      callback(null, true);
      return;
    }

    if (env.corsOrigins.includes(origin)) {
      callback(null, true);
      return;
    }

    callback(new Error(`Origin ${origin} is not allowed by CORS`));
  },
  credentials: true,
  allowedHeaders: ['Accept', 'Content-Type', 'X-CSRF-Token'],
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  optionsSuccessStatus: 204,
  maxAge: 86400,
};
