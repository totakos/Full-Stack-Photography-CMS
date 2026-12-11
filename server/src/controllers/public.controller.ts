import { z } from 'zod';
import { ApiError, asyncHandler } from '../middleware/errorHandler';
import * as publicContentService from '../services/publicContent.service';
import * as videoService from '../services/video.service';
import type { AlbumSummary, ListResponse } from '../types/api';

const slugParamSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .max(120)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Invalid album slug'),
});

/** GET /api/public/home */
export const getHome = asyncHandler(async (_req, res) => {
  const home = await publicContentService.getHome();
  res.setHeader('Cache-Control', 'no-store');
  res.json(home);
});

/** GET /api/public/albums */
export const getAlbums = asyncHandler(async (_req, res) => {
  const albums = await publicContentService.getAlbums();
  const body: ListResponse<AlbumSummary> = { items: albums };
  res.json(body);
});

/** GET /api/public/albums/:slug */
export const getAlbumBySlug = asyncHandler(async (req, res) => {
  const parsed = slugParamSchema.safeParse(req.params);
  if (!parsed.success) throw new ApiError(400, 'Invalid album slug');

  const { slug } = parsed.data;
  const album = await publicContentService.getAlbumBySlug(slug);

  if (!album) {
    throw new ApiError(404, `Album '${slug}' not found`);
  }

  res.json(album);
});

/** GET /api/public/videos */
export const getVideos = asyncHandler(async (_req, res) => {
  const items = await videoService.listPublicVideos();
  res.json({ items });
});
