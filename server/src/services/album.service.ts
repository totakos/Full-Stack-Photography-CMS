import { MediaType, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { ApiError } from '../middleware/errorHandler';
import type { AlbumUpsertInput, ReorderAlbumsInput } from '../validators/album.schema';

export interface AdminActor {
  id: string;
  email: string;
}

const coverAssetSelect = {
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

const albumSelect = {
  id: true,
  title: true,
  label: true,
  slug: true,
  description: true,
  countText: true,
  coverAssetId: true,
  orderIndex: true,
  isPublished: true,
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
  coverAsset: { select: coverAssetSelect },
  _count: { select: { photos: { where: { deletedAt: null } } } },
} satisfies Prisma.AlbumSelect;

type AlbumRecord = Prisma.AlbumGetPayload<{ select: typeof albumSelect }>;
type CoverAssetRecord = Prisma.MediaAssetGetPayload<{ select: typeof coverAssetSelect }>;

interface CoverAssetPreview {
  id: string;
  type: string;
  url: string;
  originalFilename: string | null;
  width: number | null;
  height: number | null;
  altText: string | null;
}

interface AdminAlbum {
  id: string;
  title: string;
  label: string;
  slug: string;
  description: string;
  countText: string;
  coverAssetId: string | null;
  coverAsset: CoverAssetPreview | null;
  orderIndex: number;
  isPublished: boolean;
  photoCount: number;
  createdAt: string;
  updatedAt: string;
}

function coverPreview(asset: CoverAssetRecord | null): CoverAssetPreview | null {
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

function toAdminAlbum(album: AlbumRecord): AdminAlbum {
  return {
    id: album.id,
    title: album.title,
    label: album.label,
    slug: album.slug,
    description: album.description ?? '',
    countText: album.countText ?? '',
    coverAssetId: album.coverAssetId,
    coverAsset: coverPreview(album.coverAsset),
    orderIndex: album.orderIndex,
    isPublished: album.isPublished,
    photoCount: album._count.photos,
    createdAt: album.createdAt.toISOString(),
    updatedAt: album.updatedAt.toISOString(),
  };
}

function slugify(value: string): string {
  const slug = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');

  return slug || 'album';
}

async function slugExists(tx: Prisma.TransactionClient, slug: string, excludeId?: string): Promise<boolean> {
  const existing = await tx.album.findFirst({
    where: {
      slug,
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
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

async function resolveSlug(tx: Prisma.TransactionClient, input: AlbumUpsertInput, excludeId?: string): Promise<string> {
  if (!input.slug) return generateUniqueSlug(tx, input.title, excludeId);

  if (await slugExists(tx, input.slug, excludeId)) {
    throw new ApiError(409, 'Album slug already exists.');
  }

  return input.slug;
}

async function assertCoverAsset(
  tx: Prisma.TransactionClient,
  coverAssetId: string | null | undefined,
): Promise<void> {
  if (coverAssetId === undefined || coverAssetId === null) return;

  const asset = await tx.mediaAsset.findFirst({
    where: { id: coverAssetId, deletedAt: null, type: MediaType.IMAGE },
    select: { id: true },
  });

  if (!asset) {
    throw new ApiError(400, 'Cover image must be an existing image asset.');
  }
}

async function nextOrderIndex(tx: Prisma.TransactionClient): Promise<number> {
  const result = await tx.album.aggregate({
    where: { deletedAt: null },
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
      entityType: 'Album',
      entityId,
      metadata: { ...metadata, adminId: actor.id, adminEmail: actor.email } as Prisma.InputJsonValue,
    },
  });
}

function changedFields(before: AlbumRecord, input: AlbumUpsertInput, slug: string, orderIndex: number): string[] {
  const nextCoverAssetId = input.coverAssetId === undefined ? before.coverAssetId : input.coverAssetId;
  const checks: Array<[string, string | number | boolean | null | undefined, string | number | boolean | null | undefined]> = [
    ['title', before.title, input.title],
    ['label', before.label, input.label],
    ['slug', before.slug, slug],
    ['description', before.description, input.description],
    ['countText', before.countText, input.countText],
    ['coverAssetId', before.coverAssetId, nextCoverAssetId],
    ['orderIndex', before.orderIndex, orderIndex],
    ['isPublished', before.isPublished, input.isPublished],
  ];

  return checks
    .filter(([, previous, next]) => (previous ?? '') !== (next ?? ''))
    .map(([field]) => field);
}

export async function listAlbums() {
  const albums = await prisma.album.findMany({
    where: { deletedAt: null },
    orderBy: [{ orderIndex: 'asc' }, { createdAt: 'desc' }],
    select: albumSelect,
  });

  return { items: albums.map(toAdminAlbum) };
}

export async function getAlbum(id: string) {
  const album = await prisma.album.findFirst({
    where: { id, deletedAt: null },
    select: albumSelect,
  });

  if (!album) throw new ApiError(404, 'Album not found');
  return toAdminAlbum(album);
}

export async function createAlbum(input: AlbumUpsertInput, actor: AdminActor) {
  return prisma.$transaction(async (tx) => {
    await assertCoverAsset(tx, input.coverAssetId);
    const slug = await resolveSlug(tx, input);
    const orderIndex = input.orderIndex ?? (await nextOrderIndex(tx));

    const album = await tx.album.create({
      data: {
        title: input.title,
        label: input.label,
        slug,
        description: input.description || null,
        countText: input.countText || null,
        coverAssetId: input.coverAssetId ?? null,
        orderIndex,
        isPublished: input.isPublished,
      },
      select: albumSelect,
    });

    await writeAudit(tx, actor, 'ALBUM_CREATED', album.id, {
      slug: album.slug,
      isPublished: album.isPublished,
      coverAssetId: album.coverAssetId,
    });

    if (album.isPublished) {
      await writeAudit(tx, actor, 'ALBUM_PUBLISHED', album.id, { slug: album.slug });
    }

    return toAdminAlbum(album);
  });
}

export async function updateAlbum(id: string, input: AlbumUpsertInput, actor: AdminActor) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.album.findFirst({
      where: { id, deletedAt: null },
      select: albumSelect,
    });
    if (!existing) throw new ApiError(404, 'Album not found');

    await assertCoverAsset(tx, input.coverAssetId);
    const slug = await resolveSlug(tx, input, id);
    const orderIndex = input.orderIndex ?? existing.orderIndex;
    const fields = changedFields(existing, input, slug, orderIndex);

    const album = await tx.album.update({
      where: { id },
      data: {
        title: input.title,
        label: input.label,
        slug,
        description: input.description || null,
        countText: input.countText || null,
        coverAssetId: input.coverAssetId === undefined ? undefined : input.coverAssetId,
        orderIndex,
        isPublished: input.isPublished,
      },
      select: albumSelect,
    });

    await writeAudit(tx, actor, 'ALBUM_UPDATED', album.id, {
      slug: album.slug,
      changedFields: fields,
    });

    if (existing.isPublished !== album.isPublished) {
      await writeAudit(
        tx,
        actor,
        album.isPublished ? 'ALBUM_PUBLISHED' : 'ALBUM_UNPUBLISHED',
        album.id,
        { slug: album.slug },
      );
    }

    return toAdminAlbum(album);
  });
}

export async function softDeleteAlbum(id: string, actor: AdminActor): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.album.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, slug: true, isPublished: true },
    });
    if (!existing) throw new ApiError(404, 'Album not found');

    await tx.album.update({
      where: { id },
      data: { deletedAt: new Date(), isPublished: false },
    });

    await writeAudit(tx, actor, 'ALBUM_DELETED', id, {
      slug: existing.slug,
      wasPublished: existing.isPublished,
    });

    if (existing.isPublished) {
      await writeAudit(tx, actor, 'ALBUM_UNPUBLISHED', id, {
        slug: existing.slug,
        reason: 'soft_delete',
      });
    }
  });
}

export async function reorderAlbums(input: ReorderAlbumsInput, actor: AdminActor) {
  return prisma.$transaction(async (tx) => {
    const ids = input.items.map((item) => item.id);
    const existing = await tx.album.findMany({
      where: { id: { in: ids }, deletedAt: null },
      select: { id: true },
    });
    if (existing.length !== ids.length) {
      throw new ApiError(400, 'One or more albums could not be found.');
    }

    for (const item of input.items) {
      await tx.album.update({
        where: { id: item.id },
        data: { orderIndex: item.orderIndex },
      });
    }

    await writeAudit(tx, actor, 'ALBUMS_REORDERED', null, {
      items: input.items,
    });
  });

  return listAlbums();
}
