import { MediaType, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { ApiError } from '../middleware/errorHandler';
import type { HomeContentUpdateInput } from '../validators/homeContent.schema';

export interface AdminActor {
  id: string;
  email: string;
}

const mediaPreviewSelect = {
  id: true,
  type: true,
  url: true,
  secureUrl: true,
  originalFilename: true,
  mimeType: true,
  width: true,
  height: true,
  altText: true,
  deletedAt: true,
} satisfies Prisma.MediaAssetSelect;

const homeContentInclude = {
  heroVideoAsset: { select: mediaPreviewSelect },
  heroPosterAsset: { select: mediaPreviewSelect },
  bioPortraitAsset: { select: mediaPreviewSelect },
} satisfies Prisma.HomeContentInclude;

const siteSettingsSelect = {
  id: true,
  brandFirstName: true,
  brandLastName: true,
  contactEmail: true,
  instagramUrl: true,
  behanceUrl: true,
  footerCopyright: true,
  updatedAt: true,
} satisfies Prisma.SiteSettingsSelect;

type HomeWithMedia = Prisma.HomeContentGetPayload<{ include: typeof homeContentInclude }>;
type SettingsRecord = Prisma.SiteSettingsGetPayload<{ select: typeof siteSettingsSelect }>;
type MediaPreviewRecord = Prisma.MediaAssetGetPayload<{ select: typeof mediaPreviewSelect }>;

interface AdminHomeContentResponse {
  homeContent: {
    heroOverline: string;
    heroTitle: string;
    heroHighlightedWord: string;
    heroSubtitle: string;
    heroVideoAssetId: string | null;
    heroPosterAssetId: string | null;
    bioTitle: string;
    bioQuote: string;
    bioText: string;
    bioPortraitAssetId: string | null;
  };
  siteSettings: {
    brandFirstName: string;
    brandLastName: string;
    contactEmail: string;
    instagramUrl: string;
    behanceUrl: string;
    footerCopyright: string;
  };
  media: {
    heroVideo: MediaPreview | null;
    heroPoster: MediaPreview | null;
    heroPosterAsset: MediaPreview | null;
    bioPortrait: MediaPreview | null;
    bioPortraitAsset: MediaPreview | null;
  };
  updatedAt: {
    homeContent: string;
    siteSettings: string;
  };
}

interface MediaPreview {
  id: string;
  type: string;
  url: string;
  originalFilename: string | null;
  mimeType: string | null;
  width: number | null;
  height: number | null;
  altText: string | null;
}

function mediaPreview(asset: MediaPreviewRecord | null): MediaPreview | null {
  if (!asset || asset.deletedAt) return null;
  return {
    id: asset.id,
    type: asset.type,
    url: asset.secureUrl ?? asset.url,
    originalFilename: asset.originalFilename,
    mimeType: asset.mimeType,
    width: asset.width,
    height: asset.height,
    altText: asset.altText,
  };
}

function toAdminShape(home: HomeWithMedia, settings: SettingsRecord): AdminHomeContentResponse {
  const heroPoster = mediaPreview(home.heroPosterAsset);
  const bioPortrait = mediaPreview(home.bioPortraitAsset);

  return {
    homeContent: {
      heroOverline: home.heroOverline,
      heroTitle: home.heroTitle,
      heroHighlightedWord: home.heroHighlightedWord ?? '',
      heroSubtitle: home.heroSubtitle,
      heroVideoAssetId: home.heroVideoAssetId,
      heroPosterAssetId: home.heroPosterAssetId,
      bioTitle: home.bioTitle,
      bioQuote: home.bioQuote,
      bioText: home.bioText,
      bioPortraitAssetId: home.bioPortraitAssetId,
    },
    siteSettings: {
      brandFirstName: settings.brandFirstName,
      brandLastName: settings.brandLastName,
      contactEmail: settings.contactEmail,
      instagramUrl: settings.instagramUrl ?? '',
      behanceUrl: settings.behanceUrl ?? '',
      footerCopyright: settings.footerCopyright,
    },
    media: {
      heroVideo: mediaPreview(home.heroVideoAsset),
      heroPoster,
      heroPosterAsset: heroPoster,
      bioPortrait,
      bioPortraitAsset: bioPortrait,
    },
    updatedAt: {
      homeContent: home.updatedAt.toISOString(),
      siteSettings: settings.updatedAt.toISOString(),
    },
  };
}

function changedFields(
  input: HomeContentUpdateInput,
  home: HomeWithMedia,
  settings: SettingsRecord,
): string[] {
  const heroVideoAssetId =
    input.homeContent.heroVideoAssetId === undefined ? home.heroVideoAssetId : input.homeContent.heroVideoAssetId;
  const heroPosterAssetId =
    input.homeContent.heroPosterAssetId === undefined ? home.heroPosterAssetId : input.homeContent.heroPosterAssetId;
  const bioPortraitAssetId =
    input.homeContent.bioPortraitAssetId === undefined ? home.bioPortraitAssetId : input.homeContent.bioPortraitAssetId;

  const checks: Array<[string, string | null | undefined, string | null | undefined]> = [
    ['homeContent.heroOverline', home.heroOverline, input.homeContent.heroOverline],
    ['homeContent.heroTitle', home.heroTitle, input.homeContent.heroTitle],
    ['homeContent.heroHighlightedWord', home.heroHighlightedWord, input.homeContent.heroHighlightedWord],
    ['homeContent.heroSubtitle', home.heroSubtitle, input.homeContent.heroSubtitle],
    ['homeContent.heroVideoAssetId', home.heroVideoAssetId, heroVideoAssetId],
    ['homeContent.heroPosterAssetId', home.heroPosterAssetId, heroPosterAssetId],
    ['homeContent.bioTitle', home.bioTitle, input.homeContent.bioTitle],
    ['homeContent.bioQuote', home.bioQuote, input.homeContent.bioQuote],
    ['homeContent.bioText', home.bioText, input.homeContent.bioText],
    ['homeContent.bioPortraitAssetId', home.bioPortraitAssetId, bioPortraitAssetId],
    ['siteSettings.brandFirstName', settings.brandFirstName, input.siteSettings.brandFirstName],
    ['siteSettings.brandLastName', settings.brandLastName, input.siteSettings.brandLastName],
    ['siteSettings.contactEmail', settings.contactEmail, input.siteSettings.contactEmail],
    ['siteSettings.instagramUrl', settings.instagramUrl, input.siteSettings.instagramUrl],
    ['siteSettings.behanceUrl', settings.behanceUrl, input.siteSettings.behanceUrl],
    ['siteSettings.footerCopyright', settings.footerCopyright, input.siteSettings.footerCopyright],
  ];

  return checks
    .filter(([, before, after]) => (before ?? '') !== (after ?? ''))
    .map(([field]) => field);
}

async function assertImageAsset(
  tx: Prisma.TransactionClient,
  assetId: string | null | undefined,
  label: string,
): Promise<void> {
  if (assetId === undefined || assetId === null) return;

  const asset = await tx.mediaAsset.findFirst({
    where: { id: assetId, deletedAt: null, type: MediaType.IMAGE },
    select: { id: true },
  });

  if (!asset) {
    throw new ApiError(400, `${label} must be an existing image asset.`);
  }
}

async function assertVideoAsset(
  tx: Prisma.TransactionClient,
  assetId: string | null | undefined,
  label: string,
): Promise<void> {
  if (assetId === undefined || assetId === null) return;

  const asset = await tx.mediaAsset.findFirst({
    where: { id: assetId, deletedAt: null, type: MediaType.VIDEO },
    select: { id: true },
  });

  if (!asset) {
    throw new ApiError(400, `${label} must be an existing video asset.`);
  }
}

export async function getAdminHomeContent(): Promise<AdminHomeContentResponse> {
  const [home, settings] = await Promise.all([
    prisma.homeContent.findFirst({
      orderBy: { createdAt: 'asc' },
      include: homeContentInclude,
    }),
    prisma.siteSettings.findFirst({
      orderBy: { createdAt: 'asc' },
      select: siteSettingsSelect,
    }),
  ]);

  if (!home || !settings) {
    throw new ApiError(500, 'Site content has not been seeded yet');
  }

  return toAdminShape(home, settings);
}

export async function updateAdminHomeContent(
  input: HomeContentUpdateInput,
  actor: AdminActor,
): Promise<AdminHomeContentResponse> {
  return prisma.$transaction(async (tx) => {
    const home = await tx.homeContent.findFirst({
      orderBy: { createdAt: 'asc' },
      include: homeContentInclude,
    });
    const settings = await tx.siteSettings.findFirst({
      orderBy: { createdAt: 'asc' },
      select: siteSettingsSelect,
    });

    if (!home || !settings) {
      throw new ApiError(500, 'Site content has not been seeded yet');
    }

    const fields = changedFields(input, home, settings);
    const heroVideoChanged = fields.includes('homeContent.heroVideoAssetId');

    await assertVideoAsset(tx, input.homeContent.heroVideoAssetId, 'Hero video');
    await assertImageAsset(tx, input.homeContent.heroPosterAssetId, 'Hero poster image');
    await assertImageAsset(tx, input.homeContent.bioPortraitAssetId, 'Bio portrait image');

    const updatedHome = await tx.homeContent.update({
      where: { id: home.id },
      data: {
        heroOverline: input.homeContent.heroOverline,
        heroTitle: input.homeContent.heroTitle,
        heroHighlightedWord: input.homeContent.heroHighlightedWord || null,
        heroSubtitle: input.homeContent.heroSubtitle,
        heroVideoAssetId:
          input.homeContent.heroVideoAssetId === undefined ? undefined : input.homeContent.heroVideoAssetId,
        heroPosterAssetId:
          input.homeContent.heroPosterAssetId === undefined ? undefined : input.homeContent.heroPosterAssetId,
        bioTitle: input.homeContent.bioTitle,
        bioQuote: input.homeContent.bioQuote,
        bioText: input.homeContent.bioText,
        bioPortraitAssetId:
          input.homeContent.bioPortraitAssetId === undefined ? undefined : input.homeContent.bioPortraitAssetId,
      },
      include: homeContentInclude,
    });

    const updatedSettings = await tx.siteSettings.update({
      where: { id: settings.id },
      data: {
        brandFirstName: input.siteSettings.brandFirstName,
        brandLastName: input.siteSettings.brandLastName,
        contactEmail: input.siteSettings.contactEmail,
        instagramUrl: input.siteSettings.instagramUrl || null,
        behanceUrl: input.siteSettings.behanceUrl || null,
        footerCopyright: input.siteSettings.footerCopyright,
      },
      select: siteSettingsSelect,
    });

    await tx.auditLog.create({
      data: {
        action: 'HOME_CONTENT_UPDATED',
        entityType: 'HomeContent',
        entityId: updatedHome.id,
        metadata: {
          adminId: actor.id,
          adminEmail: actor.email,
          siteSettingsId: updatedSettings.id,
          changedFields: fields,
          heroVideoAssetId: updatedHome.heroVideoAssetId,
          heroPosterAssetId: updatedHome.heroPosterAssetId,
          bioPortraitAssetId: updatedHome.bioPortraitAssetId,
        } as Prisma.InputJsonValue,
      },
    });

    if (heroVideoChanged) {
      await tx.auditLog.create({
        data: {
          action: 'HERO_VIDEO_UPDATED',
          entityType: 'HomeContent',
          entityId: updatedHome.id,
          metadata: {
            adminId: actor.id,
            adminEmail: actor.email,
            heroVideoAssetId: updatedHome.heroVideoAssetId,
          } as Prisma.InputJsonValue,
        },
      });
    }

    return toAdminShape(updatedHome, updatedSettings);
  });
}
