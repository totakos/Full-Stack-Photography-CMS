import { z } from 'zod';

const HTML_CHARS = /[<>]/;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function noHtml(value: string): boolean {
  return !HTML_CHARS.test(value);
}

function textField(label: string, max: number) {
  return z
    .string({ required_error: `${label} is required` })
    .trim()
    .min(1, `${label} is required`)
    .max(max, `${label} must be ${max} characters or fewer`)
    .refine(noHtml, `${label} must be plain text`);
}

function optionalTextField(label: string, max: number) {
  return z.preprocess(
    (value) => (value == null ? '' : value),
    z
      .string()
      .trim()
      .max(max, `${label} must be ${max} characters or fewer`)
      .refine(noHtml, `${label} must be plain text`),
  );
}

const optionalSlugField = z.preprocess(
  (value) => (value == null || value === '' ? undefined : value),
  z
    .string()
    .trim()
    .toLowerCase()
    .max(120, 'Slug must be 120 characters or fewer')
    .regex(SLUG_PATTERN, 'Slug may contain lowercase letters, numbers and hyphens only')
    .optional(),
);

const optionalAssetIdField = z.preprocess(
  (value) => (value === '' || value == null ? null : value),
  z.string().trim().min(1).max(40).nullable(),
).optional();

export const videoIdParamSchema = z.object({
  id: z.string().min(1).max(40),
});

export const videoUpsertSchema = z.object({
  title: textField('Title', 150),
  slug: optionalSlugField,
  description: optionalTextField('Description', 1000),
  videoAssetId: z
    .string({ required_error: 'A video asset is required' })
    .trim()
    .min(1, 'A video asset is required')
    .max(40),
  posterAssetId: optionalAssetIdField,
  orderIndex: z.coerce.number().int().min(0).max(100000).optional(),
  isPublished: z.boolean().default(false),
});

export const reorderVideosSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        orderIndex: z.coerce.number().int().min(0).max(100000),
      }),
    )
    .min(1, 'At least one video is required')
    .max(500, 'Cannot reorder more than 500 videos at once'),
});

export type VideoUpsertInput = z.infer<typeof videoUpsertSchema>;
export type ReorderVideosInput = z.infer<typeof reorderVideosSchema>;
