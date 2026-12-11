import { MediaType, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { ApiError } from '../middleware/errorHandler';
import type { ReorderVideosInput, VideoUpsertInput } from '../validators/video.schema';

export interface AdminActor {
  id: string;
  email: string;
}

const assetSelect = {
  id: true,
  type: true,
  url: true,
  secureUrl: true,
  originalFilename: true,
  mimeType: true,
  format: true,
  width: true,
  height: true,
  durationSeconds: true,
  altText: true,
  deletedAt: true,
} satisfies Prisma.MediaAssetSelect;

const videoSelect = {
  id: true,
  title: true,
  slug: true,
  description: true,
  videoAssetId: true,
  posterAssetId: true,
  orderIndex: true,
  isPublished: true,
  createdAt: true,
  updatedAt: true,
  videoAsset: { select: assetSelect },
  posterAsset: { select: assetSelect },
} satisfies Prisma.VideoItemSelect;

type VideoRecord = Prisma.VideoItemGetPayload<{ select: typeof videoSelect }>;
type AssetRecord = Prisma.MediaAssetGetPayload<{ select: typeof assetSelect }>;

interface AssetPreview {
  id: string;
  type: string;
  url: string;
  mimeType: string | null;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  originalFilename: string | null;
  altText: string | null;
}

function assetPreview(asset: AssetRecord | null): AssetPreview | null {
  if (!asset || asset.deletedAt) return null;
  return {
    id: asset.id,
    type: asset.type,
    url: asset.secureUrl ?? asset.url,
    mimeType: asset.mimeType,
    width: asset.width,
    height: asset.height,
    durationSeconds: asset.durationSeconds,
    originalFilename: asset.originalFilename,
    altText: asset.altText,
  };
}

function toAdminVideo(video: VideoRecord) {
  return {
    id: video.id,
    title: video.title,
    slug: video.slug,
    description: video.description ?? '',
    videoAssetId: video.videoAssetId,
    posterAssetId: video.posterAssetId,
    orderIndex: video.orderIndex,
    isPublished: video.isPublished,
    video: assetPreview(video.videoAsset),
    poster: assetPreview(video.posterAsset),
    createdAt: video.createdAt.toISOString(),
    updatedAt: video.updatedAt.toISOString(),
  };
}

// ---- public DTO (no admin-only fields) ----
function toPublicVideo(video: VideoRecord) {
  const v = assetPreview(video.videoAsset);
  const p = assetPreview(video.posterAsset);
  return {
    id: video.id,
    title: video.title,
    slug: video.slug,
    description: video.description ?? '',
    video: v ? { url: v.url, type: v.type, width: v.width, height: v.height, durationSeconds: v.durationSeconds } : null,
    poster: p ? { url: p.url, alt: p.altText ?? '', width: p.width, height: p.height } : null,
  };
}

// ---- slug helpers ----
function slugify(value: string): string {
  const slug = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
  return slug || 'video';
}

async function slugExists(tx: Prisma.TransactionClient, slug: string, excludeId?: string): Promise<boolean> {
  const existing = await tx.videoItem.findFirst({
    where: { slug, ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { id: true },
  });
  return Boolean(existing);
}

async function generateUniqueSlug(tx: Prisma.TransactionClient, title: string, excludeId?: string): Promise<string> {
  const base = slugify(title).slice(0, 100);
  let candidate = base;
  let suffix = 2;
  while (await slugExists(tx, candidate, excludeId)) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  return candidate;
}

async function resolveSlug(tx: Prisma.TransactionClient, input: VideoUpsertInput, excludeId?: string): Promise<string> {
  if (!input.slug) return generateUniqueSlug(tx, input.title, excludeId);
  if (await slugExists(tx, input.slug, excludeId)) {
    throw new ApiError(409, 'Video slug already exists.');
  }
  return input.slug;
}

// ---- asset assertions ----
async function assertVideoAsset(tx: Prisma.TransactionClient, assetId: string): Promise<void> {
  const asset = await tx.mediaAsset.findFirst({
    where: { id: assetId, deletedAt: null, type: MediaType.VIDEO },
    select: { id: true },
  });
  if (!asset) throw new ApiError(400, 'Video must reference an existing video asset.');
}

async function assertPosterAsset(tx: Prisma.TransactionClient, assetId: string | null | undefined): Promise<void> {
  if (assetId === undefined || assetId === null) return;
  const asset = await tx.mediaAsset.findFirst({
    where: { id: assetId, deletedAt: null, type: MediaType.IMAGE },
    select: { id: true },
  });
  if (!asset) throw new ApiError(400, 'Poster must be an existing image asset.');
}

async function nextOrderIndex(tx: Prisma.TransactionClient): Promise<number> {
  const result = await tx.videoItem.aggregate({ where: { deletedAt: null }, _max: { orderIndex: true } });
  return (result._max.orderIndex ?? -1) + 1;
}

async function writeAudit(
  tx: Prisma.TransactionClient,
  actor: AdminActor,
  action: string,
  entityId: string | null,
  metadata: Record<string, unknown>,
): Promise<void> {
  await tx.auditLog.create({
    data: {
      action,
      entityType: 'VideoItem',
      entityId,
      metadata: { ...metadata, adminId: actor.id, adminEmail: actor.email } as Prisma.InputJsonValue,
    },
  });
}

// ---- admin queries ----
export async function listVideos() {
  const videos = await prisma.videoItem.findMany({
    where: { deletedAt: null },
    orderBy: [{ orderIndex: 'asc' }, { createdAt: 'desc' }],
    select: videoSelect,
  });
  return { items: videos.map(toAdminVideo) };
}

export async function getVideo(id: string) {
  const video = await prisma.videoItem.findFirst({ where: { id, deletedAt: null }, select: videoSelect });
  if (!video) throw new ApiError(404, 'Video not found');
  return toAdminVideo(video);
}

export async function createVideo(input: VideoUpsertInput, actor: AdminActor) {
  return prisma.$transaction(async (tx) => {
    await assertVideoAsset(tx, input.videoAssetId);
    await assertPosterAsset(tx, input.posterAssetId);
    const slug = await resolveSlug(tx, input);
    const orderIndex = input.orderIndex ?? (await nextOrderIndex(tx));

    const video = await tx.videoItem.create({
      data: {
        title: input.title,
        slug,
        description: input.description || null,
        videoAssetId: input.videoAssetId,
        posterAssetId: input.posterAssetId ?? null,
        orderIndex,
        isPublished: input.isPublished,
      },
      select: videoSelect,
    });

    await writeAudit(tx, actor, 'VIDEO_CREATED', video.id, { slug: video.slug, videoAssetId: video.videoAssetId });
    if (video.isPublished) {
      await writeAudit(tx, actor, 'VIDEO_PUBLISHED', video.id, { slug: video.slug });
    }

    return toAdminVideo(video);
  });
}

export async function updateVideo(id: string, input: VideoUpsertInput, actor: AdminActor) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.videoItem.findFirst({ where: { id, deletedAt: null }, select: videoSelect });
    if (!existing) throw new ApiError(404, 'Video not found');

    await assertVideoAsset(tx, input.videoAssetId);
    await assertPosterAsset(tx, input.posterAssetId);
    const slug = await resolveSlug(tx, input, id);
    const orderIndex = input.orderIndex ?? existing.orderIndex;
    const nextPoster = input.posterAssetId === undefined ? existing.posterAssetId : input.posterAssetId;

    const checks: Array<[string, unknown, unknown]> = [
      ['title', existing.title, input.title],
      ['slug', existing.slug, slug],
      ['description', existing.description, input.description],
      ['videoAssetId', existing.videoAssetId, input.videoAssetId],
      ['posterAssetId', existing.posterAssetId, nextPoster],
      ['orderIndex', existing.orderIndex, orderIndex],
      ['isPublished', existing.isPublished, input.isPublished],
    ];
    const changedFields = checks.filter(([, a, b]) => (a ?? '') !== (b ?? '')).map(([f]) => f);

    const video = await tx.videoItem.update({
      where: { id },
      data: {
        title: input.title,
        slug,
        description: input.description || null,
        videoAssetId: input.videoAssetId,
        posterAssetId: input.posterAssetId === undefined ? undefined : input.posterAssetId,
        orderIndex,
        isPublished: input.isPublished,
      },
      select: videoSelect,
    });

    await writeAudit(tx, actor, 'VIDEO_UPDATED', video.id, { slug: video.slug, changedFields });
    if (existing.isPublished !== video.isPublished) {
      await writeAudit(
        tx,
        actor,
        video.isPublished ? 'VIDEO_PUBLISHED' : 'VIDEO_UNPUBLISHED',
        video.id,
        { slug: video.slug },
      );
    }

    return toAdminVideo(video);
  });
}

export async function softDeleteVideo(id: string, actor: AdminActor): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.videoItem.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, slug: true, isPublished: true },
    });
    if (!existing) throw new ApiError(404, 'Video not found');

    await tx.videoItem.update({ where: { id }, data: { deletedAt: new Date(), isPublished: false } });
    await writeAudit(tx, actor, 'VIDEO_DELETED', id, { slug: existing.slug, wasPublished: existing.isPublished });
  });
}

export async function reorderVideos(input: ReorderVideosInput, actor: AdminActor) {
  await prisma.$transaction(async (tx) => {
    const ids = input.items.map((item) => item.id);
    const existing = await tx.videoItem.findMany({
      where: { id: { in: ids }, deletedAt: null },
      select: { id: true },
    });
    if (existing.length !== ids.length) {
      throw new ApiError(400, 'One or more videos could not be found.');
    }
    for (const item of input.items) {
      await tx.videoItem.update({ where: { id: item.id }, data: { orderIndex: item.orderIndex } });
    }
    await writeAudit(tx, actor, 'VIDEOS_REORDERED', null, { items: input.items });
  });

  return listVideos();
}

// ---- public query ----
export async function listPublicVideos() {
  const videos = await prisma.videoItem.findMany({
    where: { isPublished: true, deletedAt: null },
    orderBy: { orderIndex: 'asc' },
    select: videoSelect,
  });
  // Drop any whose video asset was soft-deleted (no playable source).
  return videos.map(toPublicVideo).filter((v) => v.video && v.video.url);
}
