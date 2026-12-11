import crypto from 'node:crypto';
import type { AdminUser } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';
import { ApiError } from '../middleware/errorHandler';
import { sendMagicLinkEmail } from './email.service';

/**
 * Admin auth service.
 *
 * Security model:
 *  - The trigger phrase NEVER logs anyone in. It only starts the magic-link flow.
 *  - Raw tokens (magic + session) are high-entropy random strings returned to the
 *    caller exactly once; only their SHA-256 hashes are stored in the database.
 *  - Magic tokens are single-use and short-lived; sessions are server-side and
 *    revocable, addressed by an opaque cookie.
 */

// ---- token helpers --------------------------------------------------------

function generateToken(): string {
  // 32 bytes = 256 bits of entropy, hex-encoded (64 chars).
  return crypto.randomBytes(32).toString('hex');
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/** Constant-time string comparison (guards against timing attacks). */
function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * True if the given text is the configured admin trigger phrase.
 * Used by the contact flow to decide NOT to store the message (so the secret
 * never lands in the ContactMessage table), independent of whether email is
 * configured. Returns false when no secret is configured.
 */
export function matchesAdminTrigger(text: string): boolean {
  if (!env.adminTriggerSecret) return false;
  return safeEqual(text, env.adminTriggerSecret);
}

// ---- public surface used by the AdminUser DTO -----------------------------

export interface PublicAdmin {
  id: string;
  email: string;
  name: string | null;
  role: string;
}

function toPublicAdmin(user: AdminUser): PublicAdmin {
  return { id: user.id, email: user.email, name: user.name, role: user.role };
}

// ---- 1) trigger -> magic link ---------------------------------------------

/**
 * Validates the trigger phrase and, if correct, issues a magic login token and
 * emails the link to the configured admin email. Returns whether a link was
 * actually sent — the controller responds generically either way so the
 * endpoint never reveals whether the phrase was right.
 */
export async function requestAdminMagicLink(phrase: string, ip?: string): Promise<boolean> {
  if (!env.adminTriggerSecret || !env.adminEmail) {
    console.error('[auth] ADMIN_TRIGGER_SECRET or ADMIN_EMAIL is not configured.');
    return false;
  }

  if (!safeEqual(phrase, env.adminTriggerSecret)) {
    console.warn(`[auth] admin-trigger phrase mismatch from ip=${ip ?? 'unknown'}`);
    return false;
  }

  // Ensure the admin user exists (only ever the configured email).
  const admin = await prisma.adminUser.upsert({
    where: { email: env.adminEmail },
    update: {},
    create: { email: env.adminEmail, isActive: true },
  });

  if (!admin.isActive) {
    console.warn(`[auth] admin ${admin.email} is inactive; not sending link.`);
    return false;
  }

  const rawToken = generateToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + env.magicTokenTtlMinutes * 60 * 1000);

  await prisma.magicLoginToken.create({
    data: { adminUserId: admin.id, tokenHash, expiresAt, createdIp: ip ?? null },
  });

  const magicLink = `${env.apiBaseUrl}/auth/magic-link/verify?token=${rawToken}`;
  await sendMagicLinkEmail(admin.email, magicLink);
  console.info(`[auth] magic link issued adminId=${admin.id} ip=${ip ?? 'unknown'} expiresAt=${expiresAt.toISOString()}`);

  return true;
}

// ---- 2) verify magic link -> session --------------------------------------

export interface VerifiedSession {
  rawSessionToken: string;
  expiresAt: Date;
  admin: PublicAdmin;
}

/**
 * Verifies a magic-link token: must exist, hash-match, be unexpired and unused.
 * Atomically marks it used (so it cannot be replayed) and creates a session.
 */
export async function verifyMagicLink(rawToken: string, ip?: string): Promise<VerifiedSession> {
  const tokenHash = hashToken(rawToken);

  // Atomically claim the token: only the first request flips usedAt from null.
  const claimed = await prisma.magicLoginToken.updateMany({
    where: { tokenHash, usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  });

  if (claimed.count !== 1) {
    console.warn(`[auth] magic-link verification failed ip=${ip ?? 'unknown'}`);
    throw new ApiError(400, 'This magic link is invalid, already used, or expired.');
  }

  const tokenRow = await prisma.magicLoginToken.findUnique({
    where: { tokenHash },
    include: { adminUser: true },
  });

  if (!tokenRow || !tokenRow.adminUser.isActive) {
    console.warn(`[auth] magic-link token belongs to unavailable admin ip=${ip ?? 'unknown'}`);
    throw new ApiError(403, 'Admin account is not available.');
  }

  const session = await createSession(tokenRow.adminUser.id, ip);
  console.info(`[auth] admin session created adminId=${tokenRow.adminUser.id} ip=${ip ?? 'unknown'} expiresAt=${session.expiresAt.toISOString()}`);

  return {
    rawSessionToken: session.rawSessionToken,
    expiresAt: session.expiresAt,
    admin: toPublicAdmin(tokenRow.adminUser),
  };
}

// ---- 3) sessions ----------------------------------------------------------

async function createSession(
  adminUserId: string,
  ip?: string,
): Promise<{ rawSessionToken: string; expiresAt: Date }> {
  const rawSessionToken = generateToken();
  const sessionTokenHash = hashToken(rawSessionToken);
  const expiresAt = new Date(Date.now() + env.sessionTtlDays * 24 * 60 * 60 * 1000);

  await prisma.adminSession.create({
    data: { adminUserId, sessionTokenHash, expiresAt, createdIp: ip ?? null },
  });

  return { rawSessionToken, expiresAt };
}

/**
 * Resolves the admin behind a raw session cookie value, or null if the session
 * is missing/expired/revoked or the admin is inactive. Touches lastUsedAt.
 */
export async function getAdminFromSession(rawSessionToken: string): Promise<PublicAdmin | null> {
  if (!rawSessionToken) return null;
  const sessionTokenHash = hashToken(rawSessionToken);

  const session = await prisma.adminSession.findUnique({
    where: { sessionTokenHash },
    include: { adminUser: true },
  });

  if (!session) return null;
  if (session.revokedAt) return null;
  if (session.expiresAt.getTime() <= Date.now()) return null;
  if (!session.adminUser.isActive) return null;

  await prisma.adminSession.update({
    where: { id: session.id },
    data: { lastUsedAt: new Date() },
  });

  return toPublicAdmin(session.adminUser);
}

/** Revokes the session identified by the raw cookie value (idempotent). */
export async function revokeSession(rawSessionToken: string): Promise<void> {
  if (!rawSessionToken) return;
  const sessionTokenHash = hashToken(rawSessionToken);
  await prisma.adminSession.updateMany({
    where: { sessionTokenHash, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}
