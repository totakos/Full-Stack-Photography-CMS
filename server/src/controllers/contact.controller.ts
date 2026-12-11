import { ApiError, asyncHandler } from '../middleware/errorHandler';
import * as contactService from '../services/contact.service';
import { contactSchema } from '../validators/contact.schema';

/** POST /api/public/contact */
export const submitContact = asyncHandler(async (req, res) => {
  const parsed = contactSchema.safeParse(req.body);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new ApiError(400, first?.message ?? 'Invalid contact submission.');
  }

  // Always generic: a normal message is saved + notified; the secret phrase
  // silently triggers the magic-link flow. The response is identical for both,
  // so the visitor can never tell which happened.
  await contactService.handleContactSubmission(parsed.data, req.ip);

  res.status(202).json({
    status: 'ok',
    message: 'Thank you - your message has been received.',
  });
});
