import { MediaType, Prisma } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';
import { ApiError } from '../middleware/errorHandler';
import type { AddAlbumMediaInput, ReorderAlbumMediaInput } from '../validators/albumMedia.schema';

export interface AdminActor {
  id: string;
  email: string;
}

const backgroundAssetSelect = {
  id: true,
  type: true,
  url: true,
  secureUrl: true,
  cloudinaryPublicId: true,
  originalFilename: true,
  mimeType: true,
  format: true,
  width: true,
  height: true,
  bytes: true,
  durationSeconds: true,
  altText: true,
  deletedAt: true,
} satisfies Prisma.MediaAssetSelect;

const albumMediaSelect = {
  id: true,
  albumId: true,
  assetId: true,
  title: true,
  caption: true,
  sortOrder: true,
  isPublished: true,
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
  asset: { select: backgroundAssetSelect },
} satisfies Prisma.AlbumMediaSelect;

type AlbumMediaRecord = Prisma.AlbumMediaGetPayload<{ select: typeof albumMediaSelect }>;
type BackgroundAssetRecord = Prisma.MediaAssetGetPayload<{ select: typeof backgroundAssetSelect }>;

interface BackgroundAssetPreview {
  id: string;
  type: MediaType;
  url: string;
  secureUrl: string | null;
  originalFilename: string | null;
  mimeType: string | null;
  format: string | null;
  width: number | null;
  height: number | null;
  bytes: number | null;
  durationSeconds: number | null;
  altText: string | null;
}

export interface AdminAlbumMedia {
  id: string;
  albumId: string;
  assetId: string;
  type: MediaType;
  title: string;
  caption: string;
  sortOrder: number;
  isPublished: boolean;
  posterUrl: string;
  asset: BackgroundAssetPreview | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicAlbumBackgroundMedia {
  id: string;
  type: 'IMAGE' | 'VIDEO';
  url: string;
  posterUrl: string;
  alt: string;
  caption: string;
  title: string;
  sortOrder: number;
}

function assetUrl(asset: BackgroundAssetRecord): string {
  return asset.secureUrl ?? asset.url;
}

function insertCloudinaryTransform(url: string, resourceType: 'image' | 'video', transform: string): string {
  const marker = `/${resourceType}/upload/`;
  const index = url.indexOf(marker);
  if (index < 0) return url;
  return `${url.slice(0, index + marker.length)}${transform}/${url.slice(index + marker.length)}`;
}

function optimizedImageUrl(asset: BackgroundAssetRecord): string {
  const url = assetUrl(asset);
  if (!asset.cloudinaryPublicId) return url;
  return insertCloudinaryTransform(url, 'image', 'f_auto,q_auto,w_1800,c_limit');
}

function encodeCloudinaryPublicId(publicId: string): string {
  return publicId
    .replace(/\.[a-z0-9]+$/i, '')
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/');
}

function videoPosterUrl(asset: BackgroundAssetRecord): string {
  if (!asset.cloudinaryPublicId || !env.cloudinaryCloudName) return '';
  const publicId = encodeCloudinaryPublicId(asset.cloudinaryPublicId);
  return `https://res.cloudinary.com/${env.cloudinaryCloudName}/video/upload/so_0,f_jpg,q_auto,w_1800,c_limit/${publicId}.jpg`;
}

function posterUrl(asset: BackgroundAssetRecord): string {
  if (asset.type === MediaType.IMAGE) return optimizedImageUrl(asset);
  if (asset.type === MediaType.VIDEO) return videoPosterUrl(asset);
  return '';
}

function assetPreview(asset: BackgroundAssetRecord | null): BackgroundAssetPreview | null {
  if (!asset || asset.deletedAt) return null;
  return {
    id: asset.id,
    type: asset.type,
    url: asset.url,
    secureUrl: asset.secureUrl,
    originalFilename: asset.originalFilename,
    mimeType: asset.mimeType,
    format: asset.format,
    width: asset.width,
    height: asset.height,
    bytes: asset.bytes,
    durationSeconds: asset.durationSeconds,
    altText: asset.altText,
  };
}

function toAdminAlbumMedia(item: AlbumMediaRecord): AdminAlbumMedia {
  return {
    id: item.id,
    albumId: item.albumId,
    assetId: item.assetId,
    type: item.asset.type,
    title: item.title ?? '',
    caption: item.caption ?? '',
    sortOrder: item.sortOrder,
    isPublished: item.isPublished,
    posterUrl: posterUrl(item.asset),
    asset: assetPreview(item.asset),
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

export function toPublicAlbumBackgroundMedia(item: AlbumMediaRecord): PublicAlbumBackgroundMedia | null {
  if (item.deletedAt || item.asset.deletedAt) return null;
  if (item.asset.type !== MediaType.IMAGE && item.asset.type !== MediaType.VIDEO) return null;

  return {
    id: item.id,
    type: item.asset.type === MediaType.VIDEO ? 'VIDEO' : 'IMAGE',
    url: item.asset.type === MediaType.IMAGE ? optimizedImageUrl(item.asset) : assetUrl(item.asset),
    posterUrl: posterUrl(item.asset),
    alt: item.asset.altText ?? '',
    caption: item.caption ?? '',
    title: item.title ?? item.asset.originalFilename ?? '',
    sortOrder: item.sortOrder,
  };
}

async function assertAlbumExists(tx: Prisma.TransactionClient, albumId: string): Promise<void> {
  const album = await tx.album.findFirst({
    where: { id: albumId, deletedAt: null },
    select: { id: true },
  });
  if (!album) throw new ApiError(404, 'Album not found');
}

async function assertBackgroundAsset(
  tx: Prisma.TransactionClient,
  assetId: string,
): Promise<BackgroundAssetRecord> {
  const asset = await tx.mediaAsset.findFirst({
    where: {
      id: assetId,
      deletedAt: null,
      type: { in: [MediaType.IMAGE, MediaType.VIDEO] },
    },
    select: backgroundAssetSelect,
  });

  if (!asset) {
    throw new ApiError(400, 'Background media must be an existing image or video asset.');
  }

  return asset;
}

async function nextSortOrder(tx: Prisma.TransactionClient, albumId: string): Promise<number> {
  const result = await tx.albumMedia.aggregate({
    where: { albumId, deletedAt: null },
    _max: { sortOrder: true },
  });
  return (result._max.sortOrder ?? -1) + 1;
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
      entityType: 'AlbumMedia',
      entityId,
      metadata: { ...metadata, adminId: actor.id, adminEmail: actor.email } as Prisma.InputJsonValue,
    },
  });
}

export async function listAlbumBackgroundMedia(albumId: string) {
  await assertAlbumExists(prisma, albumId);

  const items = await prisma.albumMedia.findMany({
    where: { albumId, deletedAt: null },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    select: albumMediaSelect,
  });

  return { items: items.map(toAdminAlbumMedia) };
}

export async function addAlbumBackgroundMedia(albumId: string, input: AddAlbumMediaInput, actor: AdminActor) {
  return prisma.$transaction(async (tx) => {
    await assertAlbumExists(tx, albumId);
    const asset = await assertBackgroundAsset(tx, input.assetId);

    const duplicate = await tx.albumMedia.findFirst({
      where: { albumId, assetId: input.assetId, deletedAt: null },
      select: { id: true },
    });
    if (duplicate) throw new ApiError(409, 'This asset is already assigned to the album background.');

    const sortOrder = input.sortOrder ?? (await nextSortOrder(tx, albumId));
    const item = await tx.albumMedia.create({
      data: {
        albumId,
        assetId: input.assetId,
        title: input.title || null,
        caption: input.caption || null,
        sortOrder,
        isPublished: true,
      },
      select: albumMediaSelect,
    });

    await writeAudit(tx, actor, 'ALBUM_BACKGROUND_MEDIA_ADDED', item.id, {
      albumId,
      assetId: item.assetId,
      assetType: asset.type,
      sortOrder: item.sortOrder,
    });

    return toAdminAlbumMedia(item);
  });
}

export async function removeAlbumBackgroundMedia(id: string, actor: AdminActor): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.albumMedia.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, albumId: true, assetId: true, sortOrder: true },
    });
    if (!existing) throw new ApiError(404, 'Album background media not found');

    await tx.albumMedia.update({
      where: { id },
      data: { deletedAt: new Date(), isPublished: false },
    });

    await writeAudit(tx, actor, 'ALBUM_BACKGROUND_MEDIA_REMOVED', id, {
      albumId: existing.albumId,
      assetId: existing.assetId,
      sortOrder: existing.sortOrder,
    });
  });
}

export async function reorderAlbumBackgroundMedia(
  albumId: string,
  input: ReorderAlbumMediaInput,
  actor: AdminActor,
) {
  await prisma.$transaction(async (tx) => {
    await assertAlbumExists(tx, albumId);

    const ids = input.items.map((item) => item.id);
    const existing = await tx.albumMedia.findMany({
      where: { id: { in: ids }, albumId, deletedAt: null },
      select: { id: true },
    });
    if (existing.length !== ids.length) {
      throw new ApiError(400, 'One or more background media items do not belong to this album.');
    }

    for (const item of input.items) {
      await tx.albumMedia.update({
        where: { id: item.id },
        data: { sortOrder: item.sortOrder },
      });
    }

    await writeAudit(tx, actor, 'ALBUM_BACKGROUND_MEDIA_REORDERED', null, {
      albumId,
      items: input.items,
    });
  });

  return listAlbumBackgroundMedia(albumId);
}
