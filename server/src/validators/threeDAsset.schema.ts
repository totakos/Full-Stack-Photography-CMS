import { z } from 'zod';

const HTML_CHARS = /[<>]/;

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

const optionalAssetIdField = z.preprocess(
  (value) => (value === '' || value == null ? null : value),
  z.string().trim().min(1).max(40).nullable(),
).optional();

export const threeDIdParamSchema = z.object({
  id: z.string().min(1).max(40),
});

export const threeDUpsertSchema = z.object({
  name: textField('Name', 150),
  description: optionalTextField('Description', 1000),
  modelAssetId: z
    .string({ required_error: 'A model asset is required' })
    .trim()
    .min(1, 'A model asset is required')
    .max(40),
  thumbnailAssetId: optionalAssetIdField,
  isPublished: z.boolean().default(false),
});

export type ThreeDUpsertInput = z.infer<typeof threeDUpsertSchema>;
