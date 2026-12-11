import type { Request } from 'express';
import { ApiError, asyncHandler } from '../middleware/errorHandler';
import * as albumMediaService from '../services/albumMedia.service';
import type { AdminActor } from '../services/albumMedia.service';
import {
  addAlbumMediaSchema,
  albumMediaAlbumParamSchema,
  albumMediaIdParamSchema,
  reorderAlbumMediaSchema,
} from '../validators/albumMedia.schema';

function actorFrom(req: Request): AdminActor {
  return { id: req.admin!.id, email: req.admin!.email };
}

/** GET /api/admin/albums/:albumId/background-media */
export const list = asyncHandler(async (req, res) => {
  const params = albumMediaAlbumParamSchema.safeParse(req.params);
  if (!params.success) throw new ApiError(400, 'Invalid album id');

  const result = await albumMediaService.listAlbumBackgroundMedia(params.data.albumId);
  res.json(result);
});

/** POST /api/admin/albums/:albumId/background-media */
export const add = asyncHandler(async (req, res) => {
  const params = albumMediaAlbumParamSchema.safeParse(req.params);
  if (!params.success) throw new ApiError(400, 'Invalid album id');

  const parsed = addAlbumMediaSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Invalid background media fields');
  }

  const item = await albumMediaService.addAlbumBackgroundMedia(params.data.albumId, parsed.data, actorFrom(req));
  res.status(201).json({ item });
});

/** PATCH /api/admin/albums/:albumId/background-media/reorder */
export const reorder = asyncHandler(async (req, res) => {
  const params = albumMediaAlbumParamSchema.safeParse(req.params);
  if (!params.success) throw new ApiError(400, 'Invalid album id');

  const parsed = reorderAlbumMediaSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Invalid background media order');
  }

  const result = await albumMediaService.reorderAlbumBackgroundMedia(
    params.data.albumId,
    parsed.data,
    actorFrom(req),
  );
  res.json(result);
});

/** DELETE /api/admin/album-background-media/:id */
export const remove = asyncHandler(async (req, res) => {
  const params = albumMediaIdParamSchema.safeParse(req.params);
  if (!params.success) throw new ApiError(400, 'Invalid background media id');

  await albumMediaService.removeAlbumBackgroundMedia(params.data.id, actorFrom(req));
  res.json({ status: 'ok' });
});
