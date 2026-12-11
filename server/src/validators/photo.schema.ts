import { z } from 'zod';

const HTML_CHARS = /[<>]/;

function noHtml(value: string): boolean {
  return !HTML_CHARS.test(value);
}

/** Plain-text field (trimmed, length-capped, no angle brackets). */
function plainText(label: string, max: number) {
  return z
    .string()
    .trim()
    .max(max, `${label} must be ${max} characters or fewer`)
    .refine(noHtml, `${label} must be plain text`);
}

/** For POST: null/undefined become '' so the field is always present. */
function defaultedText(label: string, max: number) {
  return z.preprocess((value) => (value == null ? '' : value), plainText(label, max));
}

export const albumPhotosParamSchema = z.object({
  albumId: z.string().min(1).max(40),
});

export const photoIdParamSchema = z.object({
  photoId: z.string().min(1).max(40),
});

export const addPhotoSchema = z.object({
  assetId: z.string({ required_error: 'assetId is required' }).trim().min(1, 'assetId is required').max(40),
  caption: defaultedText('Caption', 500),
  altText: defaultedText('Alt text', 300),
  orderIndex: z.coerce.number().int().min(0).max(100000).optional(),
  isPublished: z.boolean().default(true),
});

// For PUT: every field is optional so omitted keys are left untouched;
// an explicit '' clears caption/altText.
export const updatePhotoSchema = z
  .object({
    caption: plainText('Caption', 500).optional(),
    altText: plainText('Alt text', 300).optional(),
    isPublished: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, { message: 'No fields to update' });

export const reorderPhotosSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        orderIndex: z.coerce.number().int().min(0).max(100000),
      }),
    )
    .min(1, 'At least one photo is required')
    .max(500, 'Cannot reorder more than 500 photos at once'),
});

export type AddPhotoInput = z.infer<typeof addPhotoSchema>;
export type UpdatePhotoInput = z.infer<typeof updatePhotoSchema>;
export type ReorderPhotosInput = z.infer<typeof reorderPhotosSchema>;
