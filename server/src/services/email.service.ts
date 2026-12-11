import { env } from '../config/env';

/**
 * Email sending.
 *
 * - If RESEND_API_KEY is configured, sends via Resend.
 * - In development without a key, logs the magic link to the console instead
 *   of failing, so the flow is fully testable offline.
 *
 * Resend is imported dynamically so the dependency is only required when a key
 * is actually present.
 */
export async function sendMagicLinkEmail(to: string, magicLink: string): Promise<void> {
  if (!env.resendApiKey) {
    console.log('────────────────────────────────────────────────────────');
    console.log('[email] RESEND_API_KEY not set — magic link (dev only):');
    console.log(`[email] to:   ${to}`);
    console.log(`[email] link: ${magicLink}`);
    console.log('────────────────────────────────────────────────────────');
    return;
  }

  const { Resend } = await import('resend');
  const resend = new Resend(env.resendApiKey);

  const { error } = await resend.emails.send({
    from: env.emailFrom,
    to,
    subject: 'Your admin login link',
    text: `Click to sign in to the admin dashboard:\n\n${magicLink}\n\nThis link can be used once and expires in ${env.magicTokenTtlMinutes} minutes. If you did not request it, ignore this email.`,
    html: `
      <div style="font-family: sans-serif; line-height: 1.6;">
        <h2>Admin sign-in</h2>
        <p>Click the button below to sign in to the admin dashboard.</p>
        <p>
          <a href="${magicLink}"
             style="display:inline-block;padding:12px 20px;background:#142823;color:#ece6d6;text-decoration:none;border-radius:6px;">
            Sign in
          </a>
        </p>
        <p style="color:#666;font-size:13px;">
          This link can be used once and expires in ${env.magicTokenTtlMinutes} minutes.
          If you did not request it, you can safely ignore this email.
        </p>
      </div>
    `,
  });

  if (error) {
    throw new Error(`Resend failed to send magic link: ${JSON.stringify(error)}`);
  }
}

/** Escape HTML special chars so user-supplied text can't inject markup in email. */
function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Notifies the admin of a new contact message. Best-effort: callers should not
 * fail the request if this throws. In dev without a Resend key, logs instead.
 */
export async function sendContactNotificationEmail(input: {
  name: string;
  email: string;
  message: string;
}): Promise<void> {
  if (!env.adminEmail) {
    console.warn('[email] ADMIN_EMAIL not set — skipping contact notification.');
    return;
  }

  if (!env.resendApiKey) {
    console.log('────────────────────────────────────────────────────────');
    console.log('[email] New contact message (dev — not emailed):');
    console.log(`[email] from: ${input.name} <${input.email}>`);
    console.log(`[email] message: ${input.message}`);
    console.log('────────────────────────────────────────────────────────');
    return;
  }

  const { Resend } = await import('resend');
  const resend = new Resend(env.resendApiKey);

  const { error } = await resend.emails.send({
    from: env.emailFrom,
    to: env.adminEmail,
    replyTo: input.email,
    subject: `New contact message from ${input.name}`,
    text: `From: ${input.name} <${input.email}>\n\n${input.message}`,
    html: `
      <div style="font-family: sans-serif; line-height: 1.6;">
        <h2>New contact message</h2>
        <p><strong>From:</strong> ${escapeHtml(input.name)} &lt;${escapeHtml(input.email)}&gt;</p>
        <p style="white-space: pre-wrap; background:#f5f5f5; padding:12px; border-radius:6px;">${escapeHtml(
          input.message,
        )}</p>
      </div>
    `,
  });

  if (error) {
    throw new Error(`Resend failed to send contact notification: ${JSON.stringify(error)}`);
  }
}
