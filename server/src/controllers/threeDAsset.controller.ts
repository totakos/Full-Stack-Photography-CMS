import type { Request } from 'express';
import { ApiError, asyncHandler } from '../middleware/errorHandler';
import * as threeDService from '../services/threeDAsset.service';
import type { AdminActor } from '../services/threeDAsset.service';
import { threeDIdParamSchema, threeDUpsertSchema } from '../validators/threeDAsset.schema';

function actorFrom(req: Request): AdminActor {
  return { id: req.admin!.id, email: req.admin!.email };
}

/** GET /api/admin/three-d-assets */
export const list = asyncHandler(async (_req, res) => {
  res.json(await threeDService.listThreeDAssets());
});

/** POST /api/admin/three-d-assets */
export const create = asyncHandler(async (req, res) => {
  const parsed = threeDUpsertSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Invalid 3D asset fields');
  }
  const asset = await threeDService.createThreeDAsset(parsed.data, actorFrom(req));
  res.status(201).json({ asset });
});

/** PUT /api/admin/three-d-assets/:id */
export const update = asyncHandler(async (req, res) => {
  const params = threeDIdParamSchema.safeParse(req.params);
  if (!params.success) throw new ApiError(400, 'Invalid 3D asset id');

  const parsed = threeDUpsertSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Invalid 3D asset fields');
  }
  const asset = await threeDService.updateThreeDAsset(params.data.id, parsed.data, actorFrom(req));
  res.json({ asset });
});

/** PATCH /api/admin/three-d-assets/:id/activate */
export const activate = asyncHandler(async (req, res) => {
  const params = threeDIdParamSchema.safeParse(req.params);
  if (!params.success) throw new ApiError(400, 'Invalid 3D asset id');

  const asset = await threeDService.activateThreeDAsset(params.data.id, actorFrom(req));
  res.json({ asset });
});

/** DELETE /api/admin/three-d-assets/:id */
export const remove = asyncHandler(async (req, res) => {
  const params = threeDIdParamSchema.safeParse(req.params);
  if (!params.success) throw new ApiError(400, 'Invalid 3D asset id');

  await threeDService.softDeleteThreeDAsset(params.data.id, actorFrom(req));
  res.json({ status: 'ok' });
});
