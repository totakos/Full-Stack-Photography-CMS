import { MediaType, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { ApiError } from '../middleware/errorHandler';
import type { AddPhotoInput, ReorderPhotosInput, UpdatePhotoInput } from '../validators/photo.schema';

export interface AdminActor {
  id: string;
  email: string;
}

const photoAssetSelect = {
  id: true,
  type: true,
  url: true,
  secureUrl: true,
  originalFilename: true,
  width: true,
  height: true,
  altText: true,
  deletedAt: true,
} satisfies Prisma.MediaAssetSelect;

const photoSelect = {
  id: true,
  albumId: true,
  assetId: true,
  caption: true,
  altText: true,
  orderIndex: true,
  isPublished: true,
  createdAt: true,
  updatedAt: true,
  asset: { select: photoAssetSelect },
} satisfies Prisma.PhotoSelect;

type PhotoRecord = Prisma.PhotoGetPayload<{ select: typeof photoSelect }>;
type PhotoAssetRecord = Prisma.MediaAssetGetPayload<{ select: typeof photoAssetSelect }>;

interface PhotoAssetPreview {
  id: string;
  type: string;
  url: string;
  originalFilename: string | null;
  width: number | null;
  height: number | null;
  altText: string | null;
}

interface AdminPhoto {
  id: string;
  albumId: string;
  assetId: string;
  caption: string;
  altText: string;
  orderIndex: number;
  isPublished: boolean;
  asset: PhotoAssetPreview | null;
  createdAt: string;
  updatedAt: string;
}

function assetPreview(asset: PhotoAssetRecord | null): PhotoAssetPreview | null {
  if (!asset || asset.deletedAt) return null;
  return {
    id: asset.id,
    type: asset.type,
    url: asset.secureUrl ?? asset.url,
    originalFilename: asset.originalFilename,
    width: asset.width,
    height: asset.height,
    altText: asset.altText,
  };
}

function toAdminPhoto(photo: PhotoRecord): AdminPhoto {
  return {
    id: photo.id,
    albumId: photo.albumId,
    assetId: photo.assetId,
    caption: photo.caption ?? '',
    altText: photo.altText ?? '',
    orderIndex: photo.orderIndex,
    isPublished: photo.isPublished,
    asset: assetPreview(photo.asset),
    createdAt: photo.createdAt.toISOString(),
    updatedAt: photo.updatedAt.toISOString(),
  };
}

async function assertAlbumExists(tx: Prisma.TransactionClient, albumId: string): Promise<void> {
  const album = await tx.album.findFirst({
    where: { id: albumId, deletedAt: null },
    select: { id: true },
  });
  if (!album) throw new ApiError(404, 'Album not found');
}

async function assertImageAsset(tx: Prisma.TransactionClient, assetId: string): Promise<void> {
  const asset = await tx.mediaAsset.findFirst({
    where: { id: assetId, deletedAt: null, type: MediaType.IMAGE },
    select: { id: true },
  });
  if (!asset) {
    throw new ApiError(400, 'Photo must reference an existing, non-deleted image asset.');
  }
}

async function nextPhotoOrderIndex(tx: Prisma.TransactionClient, albumId: string): Promise<number> {
  const result = await tx.photo.aggregate({
    where: { albumId, deletedAt: null },
    _max: { orderIndex: true },
  });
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
      entityType: 'Photo',
      entityId,
      metadata: { ...metadata, adminId: actor.id, adminEmail: actor.email } as Prisma.InputJsonValue,
    },
  });
}

/** GET — all non-deleted photos of an album, ordered by orderIndex. */
export async function listAlbumPhotos(albumId: string) {
  await assertAlbumExists(prisma, albumId);

  const photos = await prisma.photo.findMany({
    where: { albumId, deletedAt: null },
    orderBy: [{ orderIndex: 'asc' }, { createdAt: 'asc' }],
    select: photoSelect,
  });

  return { items: photos.map(toAdminPhoto) };
}

/** POST — connect an existing IMAGE asset to an album via a Photo record. */
export async function addPhotoToAlbum(albumId: string, input: AddPhotoInput, actor: AdminActor) {
  return prisma.$transaction(async (tx) => {
    await assertAlbumExists(tx, albumId);
    await assertImageAsset(tx, input.assetId);

    const orderIndex = input.orderIndex ?? (await nextPhotoOrderIndex(tx, albumId));

    const photo = await tx.photo.create({
      data: {
        albumId,
        assetId: input.assetId,
        caption: input.caption || null,
        altText: input.altText || null,
        orderIndex,
        isPublished: input.isPublished,
      },
      select: photoSelect,
    });

    await writeAudit(tx, actor, 'PHOTO_ADDED', photo.id, {
      albumId,
      assetId: photo.assetId,
      isPublished: photo.isPublished,
    });

    return toAdminPhoto(photo);
  });
}

/** PUT — edit caption / altText / isPublished only. */
export async function updatePhoto(photoId: string, input: UpdatePhotoInput, actor: AdminActor) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.photo.findFirst({
      where: { id: photoId, deletedAt: null },
      select: photoSelect,
    });
    if (!existing) throw new ApiError(404, 'Photo not found');

    const data: Prisma.PhotoUpdateInput = {};
    const changed: string[] = [];

    if (input.caption !== undefined && (existing.caption ?? '') !== input.caption) {
      data.caption = input.caption || null;
      changed.push('caption');
    }
    if (input.altText !== undefined && (existing.altText ?? '') !== input.altText) {
      data.altText = input.altText || null;
      changed.push('altText');
    }
    if (input.isPublished !== undefined && existing.isPublished !== input.isPublished) {
      data.isPublished = input.isPublished;
      changed.push('isPublished');
    }

    if (changed.length === 0) {
      return toAdminPhoto(existing);
    }

    const updated = await tx.photo.update({
      where: { id: photoId },
      data,
      select: photoSelect,
    });

    await writeAudit(tx, actor, 'PHOTO_UPDATED', updated.id, {
      albumId: updated.albumId,
      changedFields: changed,
    });

    if (changed.includes('isPublished')) {
      await writeAudit(
        tx,
        actor,
        updated.isPublished ? 'PHOTO_PUBLISHED' : 'PHOTO_UNPUBLISHED',
        updated.id,
        { albumId: updated.albumId },
      );
    }

    return toAdminPhoto(updated);
  });
}

/** DELETE — soft delete the Photo relation (the MediaAsset is untouched). */
export async function softDeletePhoto(photoId: string, actor: AdminActor): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.photo.findFirst({
      where: { id: photoId, deletedAt: null },
      select: { id: true, albumId: true, assetId: true },
    });
    if (!existing) throw new ApiError(404, 'Photo not found');

    await tx.photo.update({
      where: { id: photoId },
      data: { deletedAt: new Date() },
    });

    await writeAudit(tx, actor, 'PHOTO_REMOVED', photoId, {
      albumId: existing.albumId,
      assetId: existing.assetId,
    });
  });
}

/** PATCH — reorder photos within one album. All ids must belong to it. */
export async function reorderAlbumPhotos(albumId: string, input: ReorderPhotosInput, actor: AdminActor) {
  await prisma.$transaction(async (tx) => {
    await assertAlbumExists(tx, albumId);

    const ids = input.items.map((item) => item.id);
    const existing = await tx.photo.findMany({
      where: { id: { in: ids }, albumId, deletedAt: null },
      select: { id: true },
    });
    if (existing.length !== ids.length) {
      throw new ApiError(400, 'One or more photos do not belong to this album.');
    }

    for (const item of input.items) {
      await tx.photo.update({
        where: { id: item.id },
        data: { orderIndex: item.orderIndex },
      });
    }

    await writeAudit(tx, actor, 'PHOTOS_REORDERED', null, {
      albumId,
      items: input.items,
    });
  });

  return listAlbumPhotos(albumId);
}
