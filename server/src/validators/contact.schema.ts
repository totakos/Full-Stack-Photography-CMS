import { z } from 'zod';

/**
 * Validation for POST /api/public/contact.
 * Trims first so whitespace-only fields are rejected and length caps apply to
 * the meaningful content. The message cap (3000) also bounds DB/email size.
 */
export const contactSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100, 'Name is too long'),
  email: z.string().trim().email('A valid email is required').max(150, 'Email is too long'),
  message: z.string().trim().min(1, 'Message is required').max(3000, 'Message is too long'),
});

export type ContactInput = z.infer<typeof contactSchema>;
