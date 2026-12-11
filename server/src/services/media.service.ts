import { MediaType, Prisma } from '@prisma/client';
import { cloudinary, assertCloudinaryConfigured } from '../config/cloudinary';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';
import { ApiError } from '../middleware/errorHandler';
import { SUPPORTED_IMAGE_MIME_TYPES, SUPPORTED_VIDEO_MIME_TYPES, isModelFile } from '../middleware/mediaUpload';
import type { ListMediaQuery, UploadMediaInput } from '../validators/media.schema';

export interface AdminActor {
  id: string;
  email: string;
}

interface UploadedMemoryFile {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}

interface CloudinaryUploadResult {
  public_id: string;
  url: string;
  secure_url: string;
  format?: string;
  width?: number;
  height?: number;
  bytes?: number;
  duration?: number;
  resource_type?: string;
}

const mediaSelect = {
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
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
} satisfies Prisma.MediaAssetSelect;

export interface PaginatedMediaAssets {
  items: Prisma.MediaAssetGetPayload<{ select: typeof mediaSelect }>[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

function isJpeg(buffer: Buffer): boolean {
  return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
}

function isPng(buffer: Buffer): boolean {
  return (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  );
}

function isWebp(buffer: Buffer): boolean {
  return (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  );
}

function hasValidImageSignature(file: UploadedMemoryFile): boolean {
  if (file.mimetype === 'image/jpeg') return isJpeg(file.buffer);
  if (file.mimetype === 'image/png') return isPng(file.buffer);
  if (file.mimetype === 'image/webp') return isWebp(file.buffer);
  return false;
}

function assertSupportedImage(file: UploadedMemoryFile): void {
  if (!SUPPORTED_IMAGE_MIME_TYPES.has(file.mimetype)) {
    throw new ApiError(400, 'Unsupported image type. Use jpg, jpeg, png, or webp.');
  }
  if (file.size <= 0) {
    throw new ApiError(400, 'Uploaded file is empty.');
  }
  if (file.size > env.maxImageUploadBytes) {
    throw new ApiError(400, `Image must be ${Math.floor(env.maxImageUploadBytes / 1024 / 1024)}MB or smaller.`);
  }
  if (!hasValidImageSignature(file)) {
    throw new ApiError(400, 'Uploaded file content does not match a supported image type.');
  }
}

function hasValidVideoSignature(file: UploadedMemoryFile): boolean {
  const b = file.buffer;
  if (file.mimetype === 'video/webm') {
    return b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3;
  }
  if (file.mimetype === 'video/mp4' || file.mimetype === 'video/quicktime') {
    // ISO Base Media: bytes 4..8 spell "ftyp".
    return b.length >= 12 && b.toString('ascii', 4, 8) === 'ftyp';
  }
  return false;
}

function assertSupportedVideo(file: UploadedMemoryFile): void {
  if (!SUPPORTED_VIDEO_MIME_TYPES.has(file.mimetype)) {
    throw new ApiError(400, 'Unsupported video type. Use mp4, webm, or mov.');
  }
  if (file.size <= 0) {
    throw new ApiError(400, 'Uploaded file is empty.');
  }
  if (file.size > env.maxVideoUploadBytes) {
    throw new ApiError(400, `Video must be ${Math.floor(env.maxVideoUploadBytes / 1024 / 1024)}MB or smaller.`);
  }
  if (!hasValidVideoSignature(file)) {
    throw new ApiError(400, 'Uploaded file content does not match a supported video type.');
  }
}

async function uploadImageToCloudinary(file: UploadedMemoryFile): Promise<CloudinaryUploadResult> {
  try {
    assertCloudinaryConfigured();
  } catch (err) {
    throw new ApiError(500, err instanceof Error ? err.message : 'Cloudinary is not configured.');
  }

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: env.cloudinaryImageFolder,
        resource_type: 'image',
        use_filename: true,
        unique_filename: true,
        overwrite: false,
      },
      (error, result) => {
        if (error) {
          console.error('[media] Cloudinary upload failed:', error);
          reject(new ApiError(502, 'Cloudinary upload failed. Please try again.'));
          return;
        }
        if (!result?.public_id || !result.secure_url) {
          reject(new ApiError(502, 'Cloudinary upload returned an invalid response.'));
          return;
        }
        resolve(result);
      },
    );

    stream.end(file.buffer);
  });
}

function modelExtension(file: UploadedMemoryFile): 'glb' | 'gltf' | null {
  const lower = file.originalname.toLowerCase();
  if (lower.endsWith('.glb')) return 'glb';
  if (lower.endsWith('.gltf')) return 'gltf';
  if (file.mimetype === 'model/gltf-binary') return 'glb';
  if (file.mimetype === 'model/gltf+json') return 'gltf';
  return null;
}

function hasValidModelSignature(file: UploadedMemoryFile, ext: 'glb' | 'gltf'): boolean {
  const b = file.buffer;
  if (ext === 'glb') {
    // glTF binary container starts with the ASCII magic "glTF".
    return b.length >= 4 && b.toString('ascii', 0, 4) === 'glTF';
  }
  // .gltf is JSON; first non-whitespace/BOM char must be '{'.
  let i = 0;
  if (b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) i = 3; // UTF-8 BOM
  while (i < b.length && (b[i] === 0x20 || b[i] === 0x09 || b[i] === 0x0a || b[i] === 0x0d)) i += 1;
  return i < b.length && b[i] === 0x7b; // '{'
}

function assertSupportedModel(file: UploadedMemoryFile): 'glb' | 'gltf' {
  const ext = modelExtension(file);
  if (!ext || !isModelFile(file)) {
    throw new ApiError(400, 'Unsupported 3D model. Use a .glb or .gltf file.');
  }
  if (file.size <= 0) {
    throw new ApiError(400, 'Uploaded file is empty.');
  }
  if (file.size > env.maxModelUploadBytes) {
    throw new ApiError(400, `Model must be ${Math.floor(env.maxModelUploadBytes / 1024 / 1024)}MB or smaller.`);
  }
  if (!hasValidModelSignature(file, ext)) {
    throw new ApiError(400, 'Uploaded file content does not match a valid glb/gltf model.');
  }
  return ext;
}

async function uploadModelToCloudinary(file: UploadedMemoryFile): Promise<CloudinaryUploadResult> {
  try {
    assertCloudinaryConfigured();
  } catch (err) {
    throw new ApiError(500, err instanceof Error ? err.message : 'Cloudinary is not configured.');
  }

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: env.cloudinaryModelFolder,
        resource_type: 'raw',
        use_filename: true,
        unique_filename: true,
        overwrite: false,
      },
      (error, result) => {
        if (error) {
          console.error('[media] Cloudinary model upload failed:', error);
          reject(new ApiError(502, 'Cloudinary upload failed. Please try again.'));
          return;
        }
        if (!result?.public_id || !result.secure_url) {
          reject(new ApiError(502, 'Cloudinary upload returned an invalid response.'));
          return;
        }
        resolve(result);
      },
    );

    stream.end(file.buffer);
  });
}

async function uploadVideoToCloudinary(file: UploadedMemoryFile): Promise<CloudinaryUploadResult> {
  try {
    assertCloudinaryConfigured();
  } catch (err) {
    throw new ApiError(500, err instanceof Error ? err.message : 'Cloudinary is not configured.');
  }

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: env.cloudinaryVideoFolder,
        resource_type: 'video',
        use_filename: true,
        unique_filename: true,
        overwrite: false,
      },
      (error, result) => {
        if (error) {
          console.error('[media] Cloudinary video upload failed:', error);
          reject(new ApiError(502, 'Cloudinary upload failed. Please try again.'));
          return;
        }
        if (!result?.public_id || !result.secure_url) {
          reject(new ApiError(502, 'Cloudinary upload returned an invalid response.'));
          return;
        }
        resolve(result);
      },
    );

    stream.end(file.buffer);
  });
}

async function deleteFromCloudinary(asset: { type: MediaType; cloudinaryPublicId: string }): Promise<string> {
  try {
    assertCloudinaryConfigured();
    const result = await cloudinary.uploader.destroy(asset.cloudinaryPublicId, {
      resource_type: asset.type === MediaType.VIDEO ? 'video' : asset.type === MediaType.MODEL_3D ? 'raw' : 'image',
      invalidate: true,
    });
    return String(result.result ?? 'unknown');
  } catch (err) {
    console.error('[media] Cloudinary delete failed:', err);
    throw new ApiError(502, 'Cloudinary delete failed. Please try again.');
  }
}

async function isAssetReferenced(id: string): Promise<boolean> {
  const [
    heroVideoCount,
    heroPosterCount,
    bioPortraitCount,
    albumCoverCount,
    albumBackgroundCount,
    photoCount,
    threeDModelCount,
    threeDThumbnailCount,
    videoItemVideoCount,
    videoItemPosterCount,
  ] = await Promise.all([
    prisma.homeContent.count({ where: { heroVideoAssetId: id } }),
    prisma.homeContent.count({ where: { heroPosterAssetId: id } }),
    prisma.homeContent.count({ where: { bioPortraitAssetId: id } }),
    prisma.album.count({ where: { coverAssetId: id, deletedAt: null } }),
    prisma.albumMedia.count({ where: { assetId: id, deletedAt: null } }),
    prisma.photo.count({ where: { assetId: id, deletedAt: null } }),
    prisma.threeDAsset.count({ where: { modelAssetId: id, deletedAt: null } }),
    prisma.threeDAsset.count({ where: { thumbnailAssetId: id, deletedAt: null } }),
    prisma.videoItem.count({ where: { videoAssetId: id, deletedAt: null } }),
    prisma.videoItem.count({ where: { posterAssetId: id, deletedAt: null } }),
  ]);

  return (
    heroVideoCount +
      heroPosterCount +
      bioPortraitCount +
      albumCoverCount +
      albumBackgroundCount +
      photoCount +
      threeDModelCount +
      threeDThumbnailCount +
      videoItemVideoCount +
      videoItemPosterCount >
    0
  );
}

export async function listMediaAssets(query: ListMediaQuery): Promise<PaginatedMediaAssets> {
  const { page, pageSize, type } = query;
  const where: Prisma.MediaAssetWhereInput = { deletedAt: null };
  if (type) where.type = type;

  const [items, total] = await Promise.all([
    prisma.mediaAsset.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: mediaSelect,
    }),
    prisma.mediaAsset.count({ where }),
  ]);

  return {
    items,
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function uploadMediaAsset(input: UploadMediaInput, file: UploadedMemoryFile, actor: AdminActor) {
  if (input.type !== MediaType.IMAGE && input.type !== MediaType.VIDEO && input.type !== MediaType.MODEL_3D) {
    throw new ApiError(400, 'Only IMAGE, VIDEO and MODEL_3D uploads are supported.');
  }

  let modelExt: 'glb' | 'gltf' | null = null;
  if (input.type === MediaType.VIDEO) assertSupportedVideo(file);
  else if (input.type === MediaType.MODEL_3D) modelExt = assertSupportedModel(file);
  else assertSupportedImage(file);

  const resourceType =
    input.type === MediaType.VIDEO ? 'video' : input.type === MediaType.MODEL_3D ? 'raw' : 'image';

  let uploaded: CloudinaryUploadResult | null = null;
  try {
    if (input.type === MediaType.VIDEO) uploaded = await uploadVideoToCloudinary(file);
    else if (input.type === MediaType.MODEL_3D) uploaded = await uploadModelToCloudinary(file);
    else uploaded = await uploadImageToCloudinary(file);

    return await prisma.$transaction(async (tx) => {
      const media = await tx.mediaAsset.create({
        data: {
          type: input.type,
          url: uploaded!.url,
          secureUrl: uploaded!.secure_url,
          cloudinaryPublicId: uploaded!.public_id,
          originalFilename: file.originalname,
          mimeType: file.mimetype,
          format: uploaded!.format ?? modelExt ?? null,
          width: uploaded!.width ?? null,
          height: uploaded!.height ?? null,
          bytes: uploaded!.bytes ?? file.size,
          durationSeconds: uploaded!.duration ?? null,
          altText: input.altText || null,
        },
        select: mediaSelect,
      });

      await tx.auditLog.create({
        data: {
          action: 'MEDIA_UPLOADED',
          entityType: 'MediaAsset',
          entityId: media.id,
          metadata: {
            adminId: actor.id,
            adminEmail: actor.email,
            cloudinaryPublicId: media.cloudinaryPublicId,
            originalFilename: media.originalFilename,
            mimeType: media.mimeType,
            bytes: media.bytes,
          } as Prisma.InputJsonValue,
        },
      });

      return media;
    });
  } catch (err) {
    if (uploaded?.public_id) {
      try {
        await cloudinary.uploader.destroy(uploaded.public_id, {
          resource_type: resourceType,
          invalidate: true,
        });
      } catch (cleanupErr) {
        console.error('[media] failed to cleanup Cloudinary upload after DB error:', cleanupErr);
      }
    }

    if (err instanceof ApiError) throw err;
    throw new ApiError(500, 'Media upload failed.');
  }
}

export async function softDeleteMediaAsset(id: string, actor: AdminActor) {
  const asset = await prisma.mediaAsset.findFirst({
    where: { id, deletedAt: null },
    select: mediaSelect,
  });

  if (!asset) throw new ApiError(404, 'Media asset not found');

  const referenced = await isAssetReferenced(id);
  let cloudinaryDeleteResult: string | null = null;
  let cloudinaryDeleteSkippedReason: string | null = null;

  if (referenced) {
    cloudinaryDeleteSkippedReason = 'asset_is_still_referenced';
  } else if (!asset.cloudinaryPublicId) {
    cloudinaryDeleteSkippedReason = 'not_a_cloudinary_asset';
  } else {
    cloudinaryDeleteResult = await deleteFromCloudinary({
      type: asset.type,
      cloudinaryPublicId: asset.cloudinaryPublicId,
    });
  }

  const deleted = await prisma.$transaction(async (tx) => {
    const updated = await tx.mediaAsset.update({
      where: { id },
      data: { deletedAt: new Date() },
      select: mediaSelect,
    });

    await tx.auditLog.create({
      data: {
        action: 'MEDIA_DELETED',
        entityType: 'MediaAsset',
        entityId: id,
        metadata: {
          adminId: actor.id,
          adminEmail: actor.email,
          cloudinaryPublicId: asset.cloudinaryPublicId,
          cloudinaryDeleteResult,
          cloudinaryDeleteSkippedReason,
          wasReferenced: referenced,
        } as Prisma.InputJsonValue,
      },
    });

    return updated;
  });

  return {
    media: deleted,
    cloudinaryDeleteResult,
    cloudinaryDeleteSkippedReason,
  };
}
