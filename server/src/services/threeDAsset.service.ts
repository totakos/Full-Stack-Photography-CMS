import { MediaType, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { ApiError } from '../middleware/errorHandler';
import type { ThreeDUpsertInput } from '../validators/threeDAsset.schema';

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
  bytes: true,
  width: true,
  height: true,
  altText: true,
  deletedAt: true,
} satisfies Prisma.MediaAssetSelect;

const threeDSelect = {
  id: true,
  name: true,
  description: true,
  modelAssetId: true,
  thumbnailAssetId: true,
  isActive: true,
  isPublished: true,
  createdAt: true,
  updatedAt: true,
  modelAsset: { select: assetSelect },
  thumbnailAsset: { select: assetSelect },
} satisfies Prisma.ThreeDAssetSelect;

type ThreeDRecord = Prisma.ThreeDAssetGetPayload<{ select: typeof threeDSelect }>;
type AssetRecord = Prisma.MediaAssetGetPayload<{ select: typeof assetSelect }>;

function assetPreview(asset: AssetRecord | null) {
  if (!asset || asset.deletedAt) return null;
  return {
    id: asset.id,
    type: asset.type,
    url: asset.secureUrl ?? asset.url,
    originalFilename: asset.originalFilename,
    format: asset.format,
    bytes: asset.bytes,
    width: asset.width,
    height: asset.height,
    altText: asset.altText,
  };
}

function toAdminThreeD(asset: ThreeDRecord) {
  return {
    id: asset.id,
    name: asset.name,
    description: asset.description ?? '',
    modelAssetId: asset.modelAssetId,
    thumbnailAssetId: asset.thumbnailAssetId,
    isActive: asset.isActive,
    isPublished: asset.isPublished,
    model: assetPreview(asset.modelAsset),
    thumbnail: assetPreview(asset.thumbnailAsset),
    createdAt: asset.createdAt.toISOString(),
    updatedAt: asset.updatedAt.toISOString(),
  };
}

async function assertModelAsset(tx: Prisma.TransactionClient, assetId: string): Promise<void> {
  const asset = await tx.mediaAsset.findFirst({
    where: { id: assetId, deletedAt: null, type: MediaType.MODEL_3D },
    select: { id: true },
  });
  if (!asset) throw new ApiError(400, '3D asset must reference an existing MODEL_3D asset.');
}

async function assertThumbnailAsset(tx: Prisma.TransactionClient, assetId: string | null | undefined): Promise<void> {
  if (assetId === undefined || assetId === null) return;
  const asset = await tx.mediaAsset.findFirst({
    where: { id: assetId, deletedAt: null, type: MediaType.IMAGE },
    select: { id: true },
  });
  if (!asset) throw new ApiError(400, 'Thumbnail must be an existing image asset.');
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
      entityType: 'ThreeDAsset',
      entityId,
      metadata: { ...metadata, adminId: actor.id, adminEmail: actor.email } as Prisma.InputJsonValue,
    },
  });
}

export async function listThreeDAssets() {
  const assets = await prisma.threeDAsset.findMany({
    where: { deletedAt: null },
    orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }],
    select: threeDSelect,
  });
  return { items: assets.map(toAdminThreeD) };
}

export async function createThreeDAsset(input: ThreeDUpsertInput, actor: AdminActor) {
  return prisma.$transaction(async (tx) => {
    await assertModelAsset(tx, input.modelAssetId);
    await assertThumbnailAsset(tx, input.thumbnailAssetId);

    const asset = await tx.threeDAsset.create({
      data: {
        name: input.name,
        description: input.description || null,
        modelAssetId: input.modelAssetId,
        thumbnailAssetId: input.thumbnailAssetId ?? null,
        isPublished: input.isPublished,
        isActive: false,
      },
      select: threeDSelect,
    });

    await writeAudit(tx, actor, 'THREED_ASSET_CREATED', asset.id, {
      name: asset.name,
      modelAssetId: asset.modelAssetId,
    });

    return toAdminThreeD(asset);
  });
}

export async function updateThreeDAsset(id: string, input: ThreeDUpsertInput, actor: AdminActor) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.threeDAsset.findFirst({ where: { id, deletedAt: null }, select: threeDSelect });
    if (!existing) throw new ApiError(404, '3D asset not found');

    await assertModelAsset(tx, input.modelAssetId);
    await assertThumbnailAsset(tx, input.thumbnailAssetId);

    const nextThumb = input.thumbnailAssetId === undefined ? existing.thumbnailAssetId : input.thumbnailAssetId;
    const checks: Array<[string, unknown, unknown]> = [
      ['name', existing.name, input.name],
      ['description', existing.description, input.description],
      ['modelAssetId', existing.modelAssetId, input.modelAssetId],
      ['thumbnailAssetId', existing.thumbnailAssetId, nextThumb],
      ['isPublished', existing.isPublished, input.isPublished],
    ];
    const changedFields = checks.filter(([, a, b]) => (a ?? '') !== (b ?? '')).map(([f]) => f);

    const asset = await tx.threeDAsset.update({
      where: { id },
      data: {
        name: input.name,
        description: input.description || null,
        modelAssetId: input.modelAssetId,
        thumbnailAssetId: input.thumbnailAssetId === undefined ? undefined : input.thumbnailAssetId,
        isPublished: input.isPublished,
      },
      select: threeDSelect,
    });

    await writeAudit(tx, actor, 'THREED_ASSET_UPDATED', asset.id, { name: asset.name, changedFields });
    return toAdminThreeD(asset);
  });
}

/** Activate one asset (deactivates all others) and publish it. Single-active. */
export async function activateThreeDAsset(id: string, actor: AdminActor) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.threeDAsset.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, modelAssetId: true, thumbnailAssetId: true },
    });
    if (!existing) throw new ApiError(404, '3D asset not found');

    await assertModelAsset(tx, existing.modelAssetId);
    await assertThumbnailAsset(tx, existing.thumbnailAssetId);

    await tx.threeDAsset.updateMany({ where: { id: { not: id } }, data: { isActive: false } });
    const asset = await tx.threeDAsset.update({
      where: { id },
      data: { isActive: true, isPublished: true },
      select: threeDSelect,
    });

    await writeAudit(tx, actor, 'THREED_ASSET_ACTIVATED', id, { name: asset.name });
    return toAdminThreeD(asset);
  });
}

export async function softDeleteThreeDAsset(id: string, actor: AdminActor): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.threeDAsset.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, name: true, isActive: true },
    });
    if (!existing) throw new ApiError(404, '3D asset not found');

    await tx.threeDAsset.update({ where: { id }, data: { deletedAt: new Date(), isActive: false } });
    await writeAudit(tx, actor, 'THREED_ASSET_DELETED', id, { name: existing.name, wasActive: existing.isActive });
  });
}

/** Public: the single active, published, non-deleted 3D asset (safe fields only). */
export async function getActivePublicThreeDAsset(): Promise<{
  name: string;
  modelUrl: string;
  thumbnailUrl: string | null;
} | null> {
  const asset = await prisma.threeDAsset.findFirst({
    where: { isActive: true, isPublished: true, deletedAt: null },
    select: threeDSelect,
  });
  if (!asset) return null;

  const model = assetPreview(asset.modelAsset);
  if (!model || !model.url) return null; // model asset missing/deleted -> fall back

  const thumb = assetPreview(asset.thumbnailAsset);
  return {
    name: asset.name,
    modelUrl: model.url,
    thumbnailUrl: thumb?.url ?? null,
  };
}
