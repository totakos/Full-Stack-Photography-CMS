import type { RequestHandler } from 'express';
import { ApiError } from './errorHandler';

/**
 * Catch-all for unmatched routes. Registered after all routes but before
 * the error handler, so unknown paths produce a consistent 404 body.
 */
export const notFound: RequestHandler = (req, _res, next) => {
  next(new ApiError(404, `Route ${req.method} ${req.originalUrl} not found`));
};
