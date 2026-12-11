import type { RequestHandler } from 'express';
import multer from 'multer';
import { env } from '../config/env';
import { ApiError } from './errorHandler';

export const SUPPORTED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const SUPPORTED_VIDEO_MIME_TYPES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);

// GLB/GLTF MIME types are inconsistent across browsers (often octet-stream),
// so models are recognised primarily by file extension.
export const SUPPORTED_MODEL_MIME_TYPES = new Set([
  'model/gltf-binary',
  'model/gltf+json',
]);
export const SUPPORTED_MODEL_EXTENSIONS = new Set(['.glb', '.gltf']);

export function isModelFile(file: { originalname: string; mimetype: string }): boolean {
  if (SUPPORTED_MODEL_MIME_TYPES.has(file.mimetype)) return true;
  const dot = file.originalname.lastIndexOf('.');
  const ext = dot >= 0 ? file.originalname.slice(dot).toLowerCase() : '';
  return SUPPORTED_MODEL_EXTENSIONS.has(ext);
}

// Multer enforces a single global byte cap; the per-type cap is enforced in the
// service. Use the largest so nothing is rejected prematurely.
const maxUploadBytes = Math.max(env.maxImageUploadBytes, env.maxVideoUploadBytes, env.maxModelUploadBytes);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: maxUploadBytes,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (
      SUPPORTED_IMAGE_MIME_TYPES.has(file.mimetype) ||
      SUPPORTED_VIDEO_MIME_TYPES.has(file.mimetype) ||
      isModelFile(file)
    ) {
      cb(null, true);
      return;
    }
    cb(new ApiError(400, 'Unsupported file type. Images: jpg, png, webp. Videos: mp4, webm, mov. Models: glb, gltf.'));
  },
});

export const uploadSingleMediaFile: RequestHandler = (req, res, next) => {
  upload.single('file')(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(new ApiError(400, `File must be ${Math.floor(maxUploadBytes / 1024 / 1024)}MB or smaller.`));
        return;
      }
      if (err.code === 'LIMIT_UNEXPECTED_FILE') {
        next(new ApiError(400, 'Upload one file using the field name "file".'));
        return;
      }
      next(new ApiError(400, err.message));
      return;
    }

    if (err) {
      next(err);
      return;
    }

    next();
  });
};
