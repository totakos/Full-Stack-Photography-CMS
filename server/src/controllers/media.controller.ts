import type { Request } from 'express';
import { ApiError, asyncHandler } from '../middleware/errorHandler';
import * as mediaService from '../services/media.service';
import type { AdminActor } from '../services/media.service';
import {
  listMediaQuerySchema,
  mediaIdParamSchema,
  uploadMediaSchema,
} from '../validators/media.schema';

function actorFrom(req: Request): AdminActor {
  return { id: req.admin!.id, email: req.admin!.email };
}

/** GET /api/admin/media?type&page&pageSize */
export const list = asyncHandler(async (req, res) => {
  const parsed = listMediaQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Invalid media query parameters');
  }

  const result = await mediaService.listMediaAssets(parsed.data);
  res.json(result);
});

/** POST /api/admin/media/upload multipart/form-data: file, type, altText */
export const upload = asyncHandler(async (req, res) => {
  const parsed = uploadMediaSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Invalid media upload fields');
  }

  if (!req.file) {
    throw new ApiError(400, 'Upload one file using the field name "file".');
  }

  const media = await mediaService.uploadMediaAsset(parsed.data, req.file, actorFrom(req));
  res.status(201).json({ media });
});

/** DELETE /api/admin/media/:id */
export const remove = asyncHandler(async (req, res) => {
  const params = mediaIdParamSchema.safeParse(req.params);
  if (!params.success) throw new ApiError(400, 'Invalid media asset id');

  const result = await mediaService.softDeleteMediaAsset(params.data.id, actorFrom(req));
  res.json({ status: 'ok', ...result });
});
