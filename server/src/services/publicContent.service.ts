import { MediaType, type MediaAsset as DbMediaAsset } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { ApiError } from '../middleware/errorHandler';
import { toPublicAlbumBackgroundMedia } from './albumMedia.service';
import { getActivePublicThreeDAsset } from './threeDAsset.service';
import type {
  AlbumDetail,
  AlbumSummary,
  Brand,
  HomeContent,
  MediaAsset as ApiMedia,
  NavItem,
  SceneSettings,
  SocialLink,
} from '../types/api';

/**
 * Public content service - now backed by PostgreSQL via Prisma.
 *
 * The persistence models are mapped onto the public API DTOs here so the
 * response shape stays identical to the contract the frontend expects.
 * Controllers and routes are unchanged.
 */

// Locked 3D scene geometry. This is design/implementation data, not editable
// content, so it lives in code rather than the database.
const SCENE_SETTINGS: SceneSettings['settings'] = {
  cameraPosition: { x: 0, y: 0.6, z: 7 },
  ringRadiusMin: 3.1,
  frontZ: 1.5,
  card: { width: 2.6, height: 3.5, gap: 0.7 },
};

const publicSiteSettingsSelect = {
  brandFirstName: true,
  brandLastName: true,
  contactEmail: true,
  instagramUrl: true,
  behanceUrl: true,
} as const;

// ---- Mappers -------------------------------------------------------------

/** Map a DB MediaAsset row onto the public MediaAsset DTO (object, not URL). */
function toMediaDto(asset: DbMediaAsset | null): ApiMedia {
  if (!asset || asset.deletedAt) {
    // Defensive fallback so the contract's required media fields are never null.
    return { type: 'image', provider: 'external', publicId: null, url: '', width: null, height: null, alt: '' };
  }

  const dto: ApiMedia = {
    type: asset.type === 'VIDEO' ? 'video' : 'image',
    provider: asset.cloudinaryPublicId ? 'cloudinary' : 'external',
    publicId: asset.cloudinaryPublicId,
    url: asset.secureUrl ?? asset.url,
    width: asset.width,
    height: asset.height,
    alt: asset.altText ?? '',
  };
  if (asset.format) dto.format = asset.format;
  return dto;
}

/** Split "Aris Lefkadios" -> { name: "Aris", accent: "Lefkadios" }. */
function splitBrand(fullName: string): Brand {
  const [first = '', ...rest] = fullName.trim().split(/\s+/);
  return { name: first, accent: rest.join(' ') };
}

// ---- Queries -------------------------------------------------------------

/** Full homepage content (composed from SiteSettings + HomeContent + 3D). */
export async function getHome(): Promise<HomeContent> {
  const [settings, home, activeThreeD] = await Promise.all([
    prisma.siteSettings.findFirst({
      orderBy: { createdAt: 'asc' },
      select: publicSiteSettingsSelect,
    }),
    prisma.homeContent.findFirst({
      orderBy: { createdAt: 'asc' },
      include: { heroVideoAsset: true, heroPosterAsset: true, bioPortraitAsset: true },
    }),
    getActivePublicThreeDAsset(),
  ]);

  if (!settings || !home) {
    throw new ApiError(500, 'Site content has not been seeded yet');
  }

  const nav: NavItem[] = [
    { id: 'nav_albums', label: 'Συλλογές', href: '#albums' },
    { id: 'nav_bio', label: 'Bio', href: '#bio' },
    { id: 'nav_contact', label: 'Επικοινωνία', href: '#contact' },
  ];

  const socials: SocialLink[] = [];
  if (settings.instagramUrl) {
    socials.push({ id: 'soc_ig', platform: 'instagram', label: 'Instagram', href: settings.instagramUrl });
  }
  if (settings.behanceUrl) {
    socials.push({ id: 'soc_be', platform: 'behance', label: 'Behance', href: settings.behanceUrl });
  }

  const heroPoster = toMediaDto(home.heroPosterAsset);
  const bioPortrait = toMediaDto(home.bioPortraitAsset);

  return {
    logo: { name: settings.brandFirstName, accent: settings.brandLastName },
    nav,
    hero: {
      overline: home.heroOverline,
      title: home.heroTitle,
      highlight: home.heroHighlightedWord ?? '',
      subtitle: home.heroSubtitle,
      video: toMediaDto(home.heroVideoAsset),
      poster: heroPoster,
      posterImage: heroPoster,
    },
    bio: {
      title: splitBrand(home.bioTitle),
      quote: home.bioQuote,
      text: home.bioText,
      portrait: bioPortrait,
      portraitImage: bioPortrait,
    },
    footer: {
      email: settings.contactEmail,
      socials,
    },
    scene: {
      activeObject: activeThreeD?.name ?? 'camera',
      settings: SCENE_SETTINGS,
      model: activeThreeD
        ? { name: activeThreeD.name, modelUrl: activeThreeD.modelUrl, thumbnailUrl: activeThreeD.thumbnailUrl }
        : null,
    },
  };
}

/** Published, non-deleted albums sorted by orderIndex, without photo lists. */
export async function getAlbums(): Promise<AlbumSummary[]> {
  const albums = await prisma.album.findMany({
    where: { isPublished: true, deletedAt: null },
    orderBy: { orderIndex: 'asc' },
    include: {
      coverAsset: true,
      _count: { select: { photos: { where: { isPublished: true, deletedAt: null } } } },
    },
  });

  return albums.map((album) => ({
    id: album.id,
    slug: album.slug,
    label: album.label,
    name: album.title,
    photoCount: album._count.photos,
    count: album.countText ?? '',
    cover: toMediaDto(album.coverAsset),
    orderIndex: album.orderIndex,
    isPublished: album.isPublished,
  }));
}

/** A single published album by slug, including its published photos. */
export async function getAlbumBySlug(slug: string): Promise<AlbumDetail | null> {
  const album = await prisma.album.findFirst({
    where: { slug, isPublished: true, deletedAt: null },
    include: {
      coverAsset: true,
      photos: {
        where: { isPublished: true, deletedAt: null },
        orderBy: { orderIndex: 'asc' },
        include: { asset: true },
      },
      backgroundMedia: {
        where: {
          isPublished: true,
          deletedAt: null,
          asset: { deletedAt: null, type: { in: [MediaType.IMAGE, MediaType.VIDEO] } },
        },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        include: { asset: true },
      },
    },
  });

  if (!album) return null;

  return {
    id: album.id,
    slug: album.slug,
    label: album.label,
    name: album.title,
    description: album.description ?? '',
    photoCount: album.photos.length,
    count: album.countText ?? '',
    cover: toMediaDto(album.coverAsset),
    orderIndex: album.orderIndex,
    isPublished: album.isPublished,
    photos: album.photos.map((photo) => ({
      id: photo.id,
      orderIndex: photo.orderIndex,
      caption: photo.caption ?? '',
      image: toMediaDto(photo.asset),
    })),
    backgroundMedia: album.backgroundMedia
      .map(toPublicAlbumBackgroundMedia)
      .filter((item): item is NonNullable<typeof item> => Boolean(item)),
  };
}
