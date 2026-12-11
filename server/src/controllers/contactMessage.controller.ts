import type { Request } from 'express';
import { ApiError, asyncHandler } from '../middleware/errorHandler';
import * as contactMessageService from '../services/contactMessage.service';
import type { AdminActor } from '../services/contactMessage.service';
import {
  idParamSchema,
  listQuerySchema,
  updateStatusSchema,
} from '../validators/contactMessage.schema';

/** requireAdmin guarantees req.admin is present on these routes. */
function actorFrom(req: Request): AdminActor {
  return { id: req.admin!.id, email: req.admin!.email };
}

/** GET /api/admin/contact-messages?page&pageSize&status */
export const list = asyncHandler(async (req, res) => {
  const parsed = listQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Invalid query parameters');
  }
  const result = await contactMessageService.listMessages(parsed.data);
  res.json(result);
});

/** GET /api/admin/contact-messages/:id */
export const getOne = asyncHandler(async (req, res) => {
  const params = idParamSchema.safeParse(req.params);
  if (!params.success) throw new ApiError(400, 'Invalid message id');

  const message = await contactMessageService.getMessage(params.data.id);
  res.json({ message });
});

/** PATCH /api/admin/contact-messages/:id/status */
export const updateStatus = asyncHandler(async (req, res) => {
  const params = idParamSchema.safeParse(req.params);
  if (!params.success) throw new ApiError(400, 'Invalid message id');

  const body = updateStatusSchema.safeParse(req.body);
  if (!body.success) {
    throw new ApiError(400, body.error.issues[0]?.message ?? 'Invalid status');
  }

  const message = await contactMessageService.updateStatus(
    params.data.id,
    body.data.status,
    actorFrom(req),
  );
  res.json({ message });
});

/** DELETE /api/admin/contact-messages/:id (soft delete) */
export const remove = asyncHandler(async (req, res) => {
  const params = idParamSchema.safeParse(req.params);
  if (!params.success) throw new ApiError(400, 'Invalid message id');

  await contactMessageService.softDeleteMessage(params.data.id, actorFrom(req));
  res.json({ status: 'ok' });
});
