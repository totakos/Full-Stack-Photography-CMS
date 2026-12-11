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
  (value) => (value == null || value === '' ? null : value),
  z.string().trim().min(1).max(40).nullable(),
).optional();

export const albumIdParamSchema = z.object({
  id: z.string().min(1).max(40),
});

export const albumUpsertSchema = z.object({
  title: textField('Title', 150),
  label: textField('Label', 150),
  slug: optionalSlugField,
  description: optionalTextField('Description', 1000),
  countText: optionalTextField('Count text', 150),
  coverAssetId: optionalAssetIdField,
  orderIndex: z.coerce.number().int().min(0).max(100000).optional(),
  isPublished: z.boolean().default(false),
});

export const reorderAlbumsSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        orderIndex: z.coerce.number().int().min(0).max(100000),
      }),
    )
    .min(1, 'At least one album is required')
    .max(200, 'Cannot reorder more than 200 albums at once'),
});

export type AlbumUpsertInput = z.infer<typeof albumUpsertSchema>;
export type ReorderAlbumsInput = z.infer<typeof reorderAlbumsSchema>;
