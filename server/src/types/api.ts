/**
 * Public API contract types.
 *
 * These mirror the agreed response shapes so that the frontend's
 * contentService.js can later switch from local JSON to these endpoints
 * by changing only the fetch URL. When a database is added, the persistence
 * models map onto these DTOs in the service layer.
 */

export type MediaType = 'image' | 'video';
export type MediaProvider = 'cloudinary' | 'external';

/** A media asset is always an object (never a bare URL string). */
export interface MediaAsset {
  type: MediaType;
  provider: MediaProvider;
  /** Cloudinary public id, or null for external/un-managed assets. */
  publicId: string | null;
  url: string;
  width: number | null;
  height: number | null;
  format?: string;
  alt: string;
}

export interface Brand {
  name: string;
  accent: string;
}

export interface NavItem {
  id: string;
  label: string;
  href: string;
}

export interface SocialLink {
  id: string;
  platform: string;
  label: string;
  href: string;
}

export interface HeroContent {
  overline: string;
  title: string;
  highlight: string;
  subtitle: string;
  video: MediaAsset;
  poster: MediaAsset;
  posterImage: MediaAsset;
}

export interface BioContent {
  title: Brand;
  quote: string;
  text: string;
  portrait: MediaAsset;
  portraitImage: MediaAsset;
}

export interface FooterContent {
  email: string;
  socials: SocialLink[];
}

export interface SceneSettings {
  /** Which 3D object is active in the carousel centre (admin-editable). */
  activeObject: string;
  /** Locked layout/geometry reference data (not admin-editable). */
  settings: {
    cameraPosition: { x: number; y: number; z: number };
    ringRadiusMin: number;
    frontZ: number;
    card: { width: number; height: number; gap: number };
  };
  /** The active admin-selected 3D model (safe fields only), or null. */
  model?: {
    name: string;
    modelUrl: string;
    thumbnailUrl: string | null;
  } | null;
}

export interface HomeContent {
  logo: Brand;
  nav: NavItem[];
  hero: HeroContent;
  bio: BioContent;
  footer: FooterContent;
  scene: SceneSettings;
}

export interface AlbumSummary {
  id: string;
  slug: string;
  label: string;
  name: string;
  photoCount: number;
  /** Localized display string, e.g. "38 φωτογραφίες". */
  count: string;
  cover: MediaAsset;
  orderIndex: number;
  isPublished: boolean;
}

export interface Photo {
  id: string;
  orderIndex: number;
  caption: string;
  image: MediaAsset;
}

export interface AlbumBackgroundMedia {
  id: string;
  type: 'IMAGE' | 'VIDEO';
  url: string;
  posterUrl: string;
  alt: string;
  caption: string;
  title: string;
  sortOrder: number;
}

export interface AlbumDetail extends AlbumSummary {
  description: string;
  photos: Photo[];
  backgroundMedia: AlbumBackgroundMedia[];
}

/** Generic list envelope so lists can grow metadata without breaking shape. */
export interface ListResponse<T> {
  items: T[];
}

/** Standard error body returned by the centralized error handler. */
export interface ApiErrorBody {
  error: {
    message: string;
    status: number;
  };
}
