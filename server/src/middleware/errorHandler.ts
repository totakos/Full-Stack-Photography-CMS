import type { ErrorRequestHandler, NextFunction, Request, RequestHandler, Response } from 'express';
import { env } from '../config/env';
import type { ApiErrorBody } from '../types/api';

/**
 * Operational error with an attached HTTP status code.
 * Throw this anywhere in controllers/services for predictable responses.
 */
export class ApiError extends Error {
  public readonly statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    Error.captureStackTrace?.(this, ApiError);
  }
}

/**
 * Wraps an async route handler so rejected promises are forwarded to the
 * centralized error handler instead of crashing the process.
 */
export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

/**
 * Centralized error handler. Must be registered last, after all routes.
 * Note: Express identifies this as an error handler by its four arguments.
 */
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const statusCode =
    err instanceof ApiError
      ? err.statusCode
      : typeof (err as { statusCode?: number }).statusCode === 'number'
        ? (err as { statusCode: number }).statusCode
        : 500;

  // Don't leak internal details on 5xx; log them server-side instead.
  if (statusCode >= 500) {
    console.error(`[error] ${req.method} ${req.path} status=${statusCode}`, err);
  }

  const message =
    statusCode >= 500 && env.isProduction
      ? 'Internal Server Error'
      : err instanceof Error
        ? err.message
        : 'Unexpected error';

  const body: ApiErrorBody = { error: { message, status: statusCode } };
  res.status(statusCode).json(body);
};
