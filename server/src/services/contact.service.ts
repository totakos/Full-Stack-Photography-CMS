import { ContactStatus } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { matchesAdminTrigger, requestAdminMagicLink } from './auth.service';
import { sendContactNotificationEmail } from './email.service';
import type { ContactInput } from '../validators/contact.schema';

/**
 * Remove ASCII control characters (keeping tab/newline/carriage-return) and trim.
 * This is a defensive cleanup at the storage boundary; the real XSS defense is
 * output encoding — the admin UI must render these values as text, never HTML.
 */
function sanitizeText(value: string): string {
  let out = '';
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    const isControl = (code >= 0x00 && code <= 0x1f) || code === 0x7f;
    const isAllowedWhitespace = code === 0x09 || code === 0x0a || code === 0x0d; // tab, LF, CR
    if (isControl && !isAllowedWhitespace) continue;
    out += ch;
  }
  return out.trim();
}

/**
 * Handles a public contact submission.
 *
 * If the message is exactly the admin trigger phrase, it is treated as a
 * covert admin-login trigger: the magic-link flow runs and the message is
 * NOT stored. Otherwise it is saved as a normal NEW message and the admin is
 * notified (best-effort). The caller always returns a generic success either
 * way, so visitors can never tell that a secret phrase exists.
 */
export async function handleContactSubmission(input: ContactInput, ip?: string): Promise<void> {
  // Covert admin trigger: do not persist, just kick off the magic-link flow.
  if (matchesAdminTrigger(input.message)) {
    await requestAdminMagicLink(input.message, ip);
    return;
  }

  const name = sanitizeText(input.name);
  const message = sanitizeText(input.message);
  const email = input.email; // already validated/normalized by Zod

  await prisma.contactMessage.create({
    data: { name, email, message, status: ContactStatus.NEW },
  });

  // Notification must never break the user-facing request.
  try {
    await sendContactNotificationEmail({ name, email, message });
  } catch (err) {
    console.error('[contact] notification email failed (message still saved):', err);
  }
}
