import { MediaType } from '@prisma/client';
import { z } from 'zod';

const HTML_CHARS = /[<>]/;

function noHtml(value: string): boolean {
  return !HTML_CHARS.test(value);
}

export const mediaTypeSchema = z.nativeEnum(MediaType);

export const uploadMediaSchema = z.object({
  type: mediaTypeSchema,
  altText: z.preprocess(
    (value) => (value == null ? '' : value),
    z
      .string()
      .trim()
      .max(300, 'Alt text must be 300 characters or fewer')
      .refine(noHtml, 'Alt text must be plain text'),
  ),
});

export const listMediaQuerySchema = z.object({
  type: mediaTypeSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export const mediaIdParamSchema = z.object({
  id: z.string().min(1).max(40),
});

export type UploadMediaInput = z.infer<typeof uploadMediaSchema>;
export type ListMediaQuery = z.infer<typeof listMediaQuerySchema>;
