import type { Request } from 'express';
import { ApiError, asyncHandler } from '../middleware/errorHandler';
import * as homeContentService from '../services/homeContent.service';
import type { AdminActor } from '../services/homeContent.service';
import { homeContentUpdateSchema } from '../validators/homeContent.schema';

function actorFrom(req: Request): AdminActor {
  return { id: req.admin!.id, email: req.admin!.email };
}

/** GET /api/admin/home-content */
export const getHomeContent = asyncHandler(async (_req, res) => {
  const content = await homeContentService.getAdminHomeContent();
  res.json(content);
});

/** PUT /api/admin/home-content */
export const updateHomeContent = asyncHandler(async (req, res) => {
  const parsed = homeContentUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Invalid home content');
  }

  const content = await homeContentService.updateAdminHomeContent(parsed.data, actorFrom(req));
  res.json(content);
});
