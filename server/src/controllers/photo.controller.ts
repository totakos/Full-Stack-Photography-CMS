import type { Request } from 'express';
import { ApiError, asyncHandler } from '../middleware/errorHandler';
import * as photoService from '../services/photo.service';
import type { AdminActor } from '../services/photo.service';
import {
  addPhotoSchema,
  albumPhotosParamSchema,
  photoIdParamSchema,
  reorderPhotosSchema,
  updatePhotoSchema,
} from '../validators/photo.schema';

function actorFrom(req: Request): AdminActor {
  return { id: req.admin!.id, email: req.admin!.email };
}

/** GET /api/admin/albums/:albumId/photos */
export const list = asyncHandler(async (req, res) => {
  const params = albumPhotosParamSchema.safeParse(req.params);
  if (!params.success) throw new ApiError(400, 'Invalid album id');

  const result = await photoService.listAlbumPhotos(params.data.albumId);
  res.json(result);
});

/** POST /api/admin/albums/:albumId/photos */
export const add = asyncHandler(async (req, res) => {
  const params = albumPhotosParamSchema.safeParse(req.params);
  if (!params.success) throw new ApiError(400, 'Invalid album id');

  const parsed = addPhotoSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Invalid photo fields');
  }

  const photo = await photoService.addPhotoToAlbum(params.data.albumId, parsed.data, actorFrom(req));
  res.status(201).json({ photo });
});

/** PATCH /api/admin/albums/:albumId/photos/reorder */
export const reorder = asyncHandler(async (req, res) => {
  const params = albumPhotosParamSchema.safeParse(req.params);
  if (!params.success) throw new ApiError(400, 'Invalid album id');

  const parsed = reorderPhotosSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Invalid photo order');
  }

  const result = await photoService.reorderAlbumPhotos(params.data.albumId, parsed.data, actorFrom(req));
  res.json(result);
});

/** PUT /api/admin/photos/:photoId */
export const update = asyncHandler(async (req, res) => {
  const params = photoIdParamSchema.safeParse(req.params);
  if (!params.success) throw new ApiError(400, 'Invalid photo id');

  const parsed = updatePhotoSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Invalid photo fields');
  }

  const photo = await photoService.updatePhoto(params.data.photoId, parsed.data, actorFrom(req));
  res.json({ photo });
});

/** DELETE /api/admin/photos/:photoId */
export const remove = asyncHandler(async (req, res) => {
  const params = photoIdParamSchema.safeParse(req.params);
  if (!params.success) throw new ApiError(400, 'Invalid photo id');

  await photoService.softDeletePhoto(params.data.photoId, actorFrom(req));
  res.json({ status: 'ok' });
});
