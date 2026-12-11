import type { Request } from 'express';
import { ApiError, asyncHandler } from '../middleware/errorHandler';
import * as videoService from '../services/video.service';
import type { AdminActor } from '../services/video.service';
import { reorderVideosSchema, videoIdParamSchema, videoUpsertSchema } from '../validators/video.schema';

function actorFrom(req: Request): AdminActor {
  return { id: req.admin!.id, email: req.admin!.email };
}

/** GET /api/admin/videos */
export const list = asyncHandler(async (_req, res) => {
  res.json(await videoService.listVideos());
});

/** GET /api/admin/videos/:id */
export const getOne = asyncHandler(async (req, res) => {
  const params = videoIdParamSchema.safeParse(req.params);
  if (!params.success) throw new ApiError(400, 'Invalid video id');
  res.json({ video: await videoService.getVideo(params.data.id) });
});

/** POST /api/admin/videos */
export const create = asyncHandler(async (req, res) => {
  const parsed = videoUpsertSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Invalid video fields');
  }
  const video = await videoService.createVideo(parsed.data, actorFrom(req));
  res.status(201).json({ video });
});

/** PUT /api/admin/videos/:id */
export const update = asyncHandler(async (req, res) => {
  const params = videoIdParamSchema.safeParse(req.params);
  if (!params.success) throw new ApiError(400, 'Invalid video id');

  const parsed = videoUpsertSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Invalid video fields');
  }
  const video = await videoService.updateVideo(params.data.id, parsed.data, actorFrom(req));
  res.json({ video });
});

/** DELETE /api/admin/videos/:id */
export const remove = asyncHandler(async (req, res) => {
  const params = videoIdParamSchema.safeParse(req.params);
  if (!params.success) throw new ApiError(400, 'Invalid video id');

  await videoService.softDeleteVideo(params.data.id, actorFrom(req));
  res.json({ status: 'ok' });
});

/** PATCH /api/admin/videos/reorder */
export const reorder = asyncHandler(async (req, res) => {
  const parsed = reorderVideosSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Invalid video order');
  }
  res.json(await videoService.reorderVideos(parsed.data, actorFrom(req)));
});
