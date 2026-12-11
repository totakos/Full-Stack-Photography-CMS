import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

/**
 * Centralized, typed access to environment variables.
 * Parsing/validation lives here so the rest of the app never touches
 * `process.env` directly. (Request-body validation with zod comes later.)
 */

function parseList(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseInteger(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  isProduction: (process.env.NODE_ENV ?? 'development') === 'production',
  port: parseInteger(process.env.PORT, 4000),

  // CORS allowlist. Empty array = allow all (dev convenience).
  corsOrigins: parseList(process.env.CORS_ORIGINS),

  // Body parsing
  jsonBodyLimit: process.env.JSON_BODY_LIMIT ?? '100kb',

  // Uploads
  maxImageUploadBytes: parseInteger(process.env.MAX_IMAGE_UPLOAD_BYTES, 10 * 1024 * 1024),
  maxVideoUploadBytes: parseInteger(process.env.MAX_VIDEO_UPLOAD_BYTES, 100 * 1024 * 1024),
  maxModelUploadBytes: parseInteger(process.env.MAX_MODEL_UPLOAD_BYTES, 30 * 1024 * 1024),

  // Rate limiting
  rateLimitWindowMs: parseInteger(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
  rateLimitMax: parseInteger(process.env.RATE_LIMIT_MAX, 100),
  authTriggerRateLimitWindowMs: parseInteger(process.env.AUTH_TRIGGER_RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
  authTriggerRateLimitMax: parseInteger(process.env.AUTH_TRIGGER_RATE_LIMIT_MAX, 5),
  magicVerifyRateLimitWindowMs: parseInteger(process.env.MAGIC_VERIFY_RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
  magicVerifyRateLimitMax: parseInteger(process.env.MAGIC_VERIFY_RATE_LIMIT_MAX, 10),
  contactRateLimitWindowMs: parseInteger(process.env.CONTACT_RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
  contactRateLimitMax: parseInteger(process.env.CONTACT_RATE_LIMIT_MAX, 5),
  uploadRateLimitWindowMs: parseInteger(process.env.UPLOAD_RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
  uploadRateLimitMax: parseInteger(process.env.UPLOAD_RATE_LIMIT_MAX, 20),

  // ----- Admin auth -----
  // Secret phrase that triggers the magic-link flow (NOT a password/login).
  adminTriggerSecret: process.env.ADMIN_TRIGGER_SECRET ?? '',
  // The real admin email that magic links are sent to.
  adminEmail: process.env.ADMIN_EMAIL ?? '',
  // Public base URL of THIS api, used to build magic links. e.g. http://localhost:4000/api
  apiBaseUrl: process.env.API_BASE_URL ?? `http://localhost:${parseInteger(process.env.PORT, 4000)}/api`,
  // Optional: where to send the browser after a successful magic-link verify.
  adminLoginRedirectUrl: process.env.ADMIN_LOGIN_REDIRECT_URL ?? '',
  // Cookie + token lifetimes
  cookieName: process.env.ADMIN_COOKIE_NAME ?? 'admin_session',
  csrfSecret: process.env.CSRF_SECRET ?? process.env.ADMIN_TRIGGER_SECRET ?? 'dev-csrf-secret-change-me',
  magicTokenTtlMinutes: parseInteger(process.env.MAGIC_TOKEN_TTL_MINUTES, 15),
  sessionTtlDays: parseInteger(process.env.SESSION_TTL_DAYS, 7),

  // ----- Email (Resend) -----
  resendApiKey: process.env.RESEND_API_KEY ?? '',
  emailFrom: process.env.EMAIL_FROM ?? 'CMS Admin <onboarding@resend.dev>',

  // ----- Cloudinary -----
  cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME ?? '',
  cloudinaryApiKey: process.env.CLOUDINARY_API_KEY ?? '',
  cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET ?? '',
  cloudinaryImageFolder: process.env.CLOUDINARY_IMAGE_FOLDER ?? 'photographer-cms/images',
  cloudinaryVideoFolder: process.env.CLOUDINARY_VIDEO_FOLDER ?? 'photographer-cms/videos',
  cloudinaryModelFolder: process.env.CLOUDINARY_MODEL_FOLDER ?? 'photographer-cms/models',
} as const;

export type Env = typeof env;
