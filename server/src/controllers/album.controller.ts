import type { Request } from 'express';
import { ApiError, asyncHandler } from '../middleware/errorHandler';
import * as albumService from '../services/album.service';
import type { AdminActor } from '../services/album.service';
import {
  albumIdParamSchema,
  albumUpsertSchema,
  reorderAlbumsSchema,
} from '../validators/album.schema';

function actorFrom(req: Request): AdminActor {
  return { id: req.admin!.id, email: req.admin!.email };
}

/** GET /api/admin/albums */
export const list = asyncHandler(async (_req, res) => {
  const result = await albumService.listAlbums();
  res.json(result);
});

/** GET /api/admin/albums/:id */
export const getOne = asyncHandler(async (req, res) => {
  const params = albumIdParamSchema.safeParse(req.params);
  if (!params.success) throw new ApiError(400, 'Invalid album id');

  const album = await albumService.getAlbum(params.data.id);
  res.json({ album });
});

/** POST /api/admin/albums */
export const create = asyncHandler(async (req, res) => {
  const parsed = albumUpsertSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Invalid album fields');
  }

  const album = await albumService.createAlbum(parsed.data, actorFrom(req));
  res.status(201).json({ album });
});

/** PUT /api/admin/albums/:id */
export const update = asyncHandler(async (req, res) => {
  const params = albumIdParamSchema.safeParse(req.params);
  if (!params.success) throw new ApiError(400, 'Invalid album id');

  const parsed = albumUpsertSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Invalid album fields');
  }

  const album = await albumService.updateAlbum(params.data.id, parsed.data, actorFrom(req));
  res.json({ album });
});

/** DELETE /api/admin/albums/:id */
export const remove = asyncHandler(async (req, res) => {
  const params = albumIdParamSchema.safeParse(req.params);
  if (!params.success) throw new ApiError(400, 'Invalid album id');

  await albumService.softDeleteAlbum(params.data.id, actorFrom(req));
  res.json({ status: 'ok' });
});

/** PATCH /api/admin/albums/reorder */
export const reorder = asyncHandler(async (req, res) => {
  const parsed = reorderAlbumsSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Invalid album order');
  }

  const result = await albumService.reorderAlbums(parsed.data, actorFrom(req));
  res.json(result);
});
