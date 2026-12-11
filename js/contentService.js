// contentService.js
// Adapter between the backend public API and the frontend's view-model.
//
// The rendering modules (renderHome.js, albums3d.js) expect the same shapes
// they did when content came from local JSON. This module fetches from the
// backend, maps the richer API shape down to those shapes, and (optionally)
// falls back to the local data/*.json files if the API is unreachable - so
// the rest of the frontend never changes.

import { API_BASE_URL, ENABLE_LOCAL_FALLBACK } from './config.js';

// ---------------------------------------------------------------------------
// Low-level fetch helpers
// ---------------------------------------------------------------------------

async function fetchJSON(url, options = {}) {
  const res = await fetch(url, {
    cache: options.cache || 'default',
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`Request failed ${res.status} for ${url}`);
  return res.json();
}

/** Fetch from API; if it fails and fallback is enabled, load a local JSON file. */
async function fetchWithFallback(apiPath, localPath, mapApi, mapLocal) {
  try {
    const data = await fetchJSON(`${API_BASE_URL}${apiPath}`);
    return mapApi(data);
  } catch (apiErr) {
    if (!ENABLE_LOCAL_FALLBACK) throw apiErr;
    console.warn(`[contentService] API ${apiPath} failed, falling back to ${localPath}:`, apiErr);
    const local = await fetchJSON(localPath);
    return mapLocal(local);
  }
}

// ---------------------------------------------------------------------------
// Mappers: backend API shape -> frontend view-model
// ---------------------------------------------------------------------------

/** A backend MediaAsset is an object; the frontend just needs its URL string. */
function mediaUrl(media) {
  return media && typeof media === 'object' ? media.url ?? '' : media ?? '';
}

function formatPhotoCount(value) {
  if (value === null || value === undefined || value === '') return '';
  const count = Number(value);
  if (!Number.isFinite(count) || count < 0) return '';
  const rounded = Math.trunc(count);
  return `${rounded} ${rounded === 1 ? 'φωτογραφία' : 'φωτογραφίες'}`;
}

function resolvePhotoCount(album) {
  if (album?.photoCount !== null && album?.photoCount !== undefined && album?.photoCount !== '') {
    const directCount = Number(album.photoCount);
    if (Number.isFinite(directCount) && directCount >= 0) return Math.trunc(directCount);
  }
  if (Array.isArray(album?.photos)) return album.photos.length;
  return null;
}

/** Map GET /api/public/home -> the shape renderHome.js expects. */
function mapApiHome(home) {
  return {
    logo: home.logo,
    nav: home.nav,
    hero: {
      overline: home.hero.overline,
      title: home.hero.title,
      highlight: home.hero.highlight,
      subtitle: home.hero.subtitle,
      videoUrl: mediaUrl(home.hero.video),
      poster: mediaUrl(home.hero.posterImage ?? home.hero.poster),
    },
    bio: {
      title: home.bio.title,
      quote: home.bio.quote,
      text: home.bio.text,
      portrait: mediaUrl(home.bio.portraitImage ?? home.bio.portrait),
    },
    footer: {
      email: home.footer.email,
      socials: home.footer.socials,
    },
  };
}

/** Map one backend album (summary) -> the shape albums3d.js expects. */
function mapApiAlbum(album) {
  const photoCount = resolvePhotoCount(album);

  return {
    slug: album.slug,
    label: album.label,
    name: album.name,
    photoCount,
    count: photoCount === null ? '' : formatPhotoCount(photoCount),
    cover: mediaUrl(album.cover),
    orderIndex: album.orderIndex,
  };
}

/** Map the scene block of GET /api/public/home -> threeDSettings shape. */
function mapApiScene(scene) {
  return {
    activeObject: scene?.activeObject ?? 'camera',
    // Backend nests the geometry under `settings`; the frontend reads `scene`.
    scene: scene?.settings ?? {},
    // Active admin-selected 3D model (safe fields only), or null.
    model: scene?.model ?? null,
  };
}

// ---------------------------------------------------------------------------
// Shared /home request (cached): both getHomeContent and getThreeDSettings
// derive from it, so we only hit the API once.
// ---------------------------------------------------------------------------

let _homeApiPromise = null;
function loadApiHome() {
  if (!_homeApiPromise) {
    _homeApiPromise = fetchJSON(`${API_BASE_URL}/public/home`, { cache: 'no-store' });
  }
  return _homeApiPromise;
}

// ---------------------------------------------------------------------------
// Public API (unchanged signatures)
// ---------------------------------------------------------------------------

export async function getHomeContent() {
  try {
    return mapApiHome(await loadApiHome());
  } catch (apiErr) {
    if (!ENABLE_LOCAL_FALLBACK) throw apiErr;
    console.warn('[contentService] /public/home failed, falling back to local JSON:', apiErr);
    // Local homeContent.json is already in the frontend view-model shape.
    return fetchJSON('data/homeContent.json');
  }
}

export async function getThreeDSettings() {
  try {
    const home = await loadApiHome();
    return mapApiScene(home.scene);
  } catch (apiErr) {
    if (!ENABLE_LOCAL_FALLBACK) throw apiErr;
    console.warn('[contentService] scene from /public/home failed, falling back to local JSON:', apiErr);
    // Local threeDSettings.json is already in the frontend view-model shape.
    return fetchJSON('data/threeDSettings.json');
  }
}

export async function getAlbums() {
  return fetchWithFallback(
    '/public/albums',
    'data/albums.json',
    // API: { items: [...] }, already filtered/sorted server-side.
    (data) => (data.items ?? []).map(mapApiAlbum),
    // Local fallback: raw array still needs the published filter + sort.
    (local) =>
      local
        .filter((a) => a.published)
        .sort((a, b) => a.order - b.order)
        .map((a) => {
          const photoCount = resolvePhotoCount(a);
          return {
            slug: a.slug,
            label: a.label,
            name: a.name,
            photoCount,
            count: photoCount === null ? a.count : formatPhotoCount(photoCount),
            cover: mediaUrl(a.cover),
            orderIndex: a.order,
          };
        }),
  );
}
