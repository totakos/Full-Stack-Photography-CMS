import { z } from 'zod';

const HTML_CHARS = /[<>]/;

function noHtml(value: string): boolean {
  return !HTML_CHARS.test(value);
}

const optionalTextField = (label: string, max: number) =>
  z.preprocess(
    (value) => (value == null ? '' : value),
    z
      .string()
      .trim()
      .max(max, `${label} must be ${max} characters or fewer`)
      .refine(noHtml, `${label} must be plain text`),
  );

export const albumMediaAlbumParamSchema = z.object({
  albumId: z.string().min(1).max(40),
});

export const albumMediaIdParamSchema = z.object({
  id: z.string().min(1).max(40),
});

export const addAlbumMediaSchema = z.object({
  assetId: z.string().trim().min(1, 'Asset is required').max(40),
  title: optionalTextField('Title', 150).optional(),
  caption: optionalTextField('Caption', 500).optional(),
  sortOrder: z.coerce.number().int().min(0).max(100000).optional(),
});

export const reorderAlbumMediaSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        sortOrder: z.coerce.number().int().min(0).max(100000),
      }),
    )
    .min(1, 'At least one media item is required')
    .max(200, 'Cannot reorder more than 200 media items at once'),
});

export type AddAlbumMediaInput = z.infer<typeof addAlbumMediaSchema>;
export type ReorderAlbumMediaInput = z.infer<typeof reorderAlbumMediaSchema>;
