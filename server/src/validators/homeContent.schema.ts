import { z } from 'zod';

const HTML_CHARS = /[<>]/;
const HTTP_URL = /^https?:\/\/\S+$/i;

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

const optionalUrlField = z.preprocess(
  (value) => (value == null ? '' : value),
  z
    .string()
    .trim()
    .max(500, 'URL must be 500 characters or fewer')
    .refine(noHtml, 'URL must be plain text')
    .refine((value) => value === '' || value === '#' || HTTP_URL.test(value), {
      message: 'Enter a valid http(s) URL, #, or leave it blank',
    }),
);

const optionalImageAssetIdField = z.preprocess(
  (value) => (value === '' || value == null ? null : value),
  z.string().trim().min(1).max(40).nullable(),
).optional();

export const homeContentUpdateSchema = z.object({
  homeContent: z.object({
    heroOverline: textField('Hero overline', 150),
    heroTitle: textField('Hero title', 150),
    heroHighlightedWord: optionalTextField('Hero highlighted word', 150),
    heroSubtitle: textField('Hero subtitle', 500),
    heroVideoAssetId: optionalImageAssetIdField,
    heroPosterAssetId: optionalImageAssetIdField,
    bioTitle: textField('Bio title', 150),
    bioQuote: textField('Bio quote', 500),
    bioText: textField('Bio text', 3000),
    bioPortraitAssetId: optionalImageAssetIdField,
  }),
  siteSettings: z.object({
    brandFirstName: textField('Brand first name', 150),
    brandLastName: textField('Brand last name', 150),
    contactEmail: z
      .string({ required_error: 'Contact email is required' })
      .trim()
      .max(150, 'Contact email must be 150 characters or fewer')
      .email('Contact email must be a valid email address')
      .refine(noHtml, 'Contact email must be plain text'),
    instagramUrl: optionalUrlField,
    behanceUrl: optionalUrlField,
    footerCopyright: textField('Footer copyright', 150),
  }),
});

export type HomeContentUpdateInput = z.infer<typeof homeContentUpdateSchema>;
