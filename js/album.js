// album.js — public album detail page.
// Fetches GET /api/public/albums/:slug and renders a photo gallery + lightbox.
// Read-only: no admin actions. All server text is inserted via textContent.

import { API_BASE_URL } from './config.js';
import {
  buildAlbumBackgroundMedia,
  createBackgroundController as createSharedBackgroundController,
} from './albumBackground.js';

const slug = (new URLSearchParams(window.location.search).get('slug') || '').trim();

const el = {
  loading: document.getElementById('album-loading'),
  error: document.getElementById('album-error'),
  notfound: document.getElementById('album-notfound'),
  detail: document.getElementById('album-detail'),
  hero: document.getElementById('album-hero'),
  label: document.getElementById('album-label'),
  title: document.getElementById('album-title'),
  desc: document.getElementById('album-desc'),
  meta: document.getElementById('album-meta'),
  empty: document.getElementById('album-empty'),
  gallery: document.getElementById('album-gallery'),
  // lightbox
  lightbox: document.getElementById('lightbox'),
  lbImg: document.getElementById('lightbox-img'),
  lbCaption: document.getElementById('lightbox-caption'),
  lbCounter: document.getElementById('lightbox-counter'),
  lbClose: document.getElementById('lightbox-close'),
  lbPrev: document.getElementById('lightbox-prev'),
  lbNext: document.getElementById('lightbox-next'),
};

/** Show exactly one top-level state; hide the others. */
function showState(which) {
  el.loading.classList.toggle('hidden', which !== 'loading');
  el.error.classList.toggle('hidden', which !== 'error');
  el.notfound.classList.toggle('hidden', which !== 'notfound');
  el.detail.classList.toggle('hidden', which !== 'detail');
}

function mediaUrl(media) {
  return media && typeof media === 'object' ? media.url || '' : '';
}
function mediaAlt(media) {
  return media && typeof media === 'object' ? media.alt || '' : '';
}

function formatPhotoCount(value) {
  if (value === null || value === undefined || value === '') return '';
  const count = Number(value);
  if (!Number.isFinite(count) || count < 0) return '';
  const rounded = Math.trunc(count);
  return `${rounded} ${rounded === 1 ? 'φωτογραφία' : 'φωτογραφίες'}`;
}

// Photos kept for the lightbox.
let photos = [];
let backgroundController = null;

const IMAGE_BACKGROUND_MS = 4500;
const VIDEO_BACKGROUND_MS = 4500;
const BACKGROUND_FADE_MS = 900;

function cssUrl(url) {
  return `url("${String(url).replace(/"/g, '\\"')}")`;
}

function normalizeBackgroundType(type) {
  return String(type || '').toUpperCase() === 'VIDEO' ? 'VIDEO' : 'IMAGE';
}

function buildBackgroundMedia(album) {
  const explicit = (album.backgroundMedia || [])
    .map((item, index) => ({
      id: item.id || `background-${index}`,
      type: normalizeBackgroundType(item.type),
      url: item.url || '',
      posterUrl: item.posterUrl || '',
      alt: item.alt || '',
      sortOrder: Number.isFinite(item.sortOrder) ? item.sortOrder : index,
    }))
    .filter((item) => item.url || item.posterUrl);

  if (explicit.length) return explicit.sort((a, b) => a.sortOrder - b.sortOrder);

  const photoFallback = (album.photos || [])
    .map((photo, index) => ({
      id: photo.id || `photo-${index}`,
      type: 'IMAGE',
      url: mediaUrl(photo.image),
      posterUrl: mediaUrl(photo.image),
      alt: mediaAlt(photo.image) || photo.caption || album.name,
      sortOrder: photo.orderIndex ?? index,
    }))
    .filter((item) => item.url);

  if (photoFallback.length) return photoFallback;

  const coverUrl = mediaUrl(album.cover);
  return coverUrl
    ? [{ id: 'cover', type: 'IMAGE', url: coverUrl, posterUrl: coverUrl, alt: mediaAlt(album.cover), sortOrder: 0 }]
    : [];
}

function cleanupVideo(video) {
  if (!video) return;
  video.pause();
  video.removeAttribute('src');
  video.load();
}

function cleanupLayer(layer) {
  layer.querySelectorAll('video').forEach(cleanupVideo);
  layer.textContent = '';
  layer.style.backgroundImage = '';
  layer.classList.remove('is-active');
}

function preloadImage(url) {
  return new Promise((resolve, reject) => {
    if (!url) {
      reject(new Error('Missing image URL'));
      return;
    }
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(url);
    image.onerror = () => reject(new Error('Image failed to load'));
    image.src = url;
  });
}

function createBackgroundController(hero, media) {
  const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const staticItem = media.find((item) => item.type === 'IMAGE' && item.url) || media.find((item) => item.posterUrl);

  if (prefersReducedMotion) {
    if (staticItem) hero.style.backgroundImage = cssUrl(staticItem.type === 'IMAGE' ? staticItem.url : staticItem.posterUrl);
    return { start() {}, cleanup() {} };
  }

  if (!media.length) return { start() {}, cleanup() {} };

  hero.querySelectorAll('.album-bg-layer').forEach((node) => node.remove());

  const layers = [document.createElement('div'), document.createElement('div')];
  layers.forEach((layer) => {
    layer.className = 'album-bg-layer';
    layer.setAttribute('aria-hidden', 'true');
    hero.insertBefore(layer, hero.firstChild);
  });

  let stopped = false;
  let timer = null;
  let activeLayerIndex = 0;
  let lastMediaIndex = -1;

  function clearTimer() {
    if (timer) window.clearTimeout(timer);
    timer = null;
  }

  function cleanupVideos(exceptLayer = null) {
    layers.forEach((layer) => {
      if (layer === exceptLayer) return;
      layer.querySelectorAll('video').forEach(cleanupVideo);
    });
  }

  function pickNextIndex() {
    if (media.length === 1) return 0;
    let next = Math.floor(Math.random() * media.length);
    if (next === lastMediaIndex) next = (next + 1) % media.length;
    return next;
  }

  function activateLayer(layer, visibleMs, shouldContinue = true) {
    layers.forEach((candidate) => candidate.classList.toggle('is-active', candidate === layer));
    window.setTimeout(() => {
      layers.forEach((candidate) => {
        if (candidate !== layer) cleanupLayer(candidate);
      });
    }, BACKGROUND_FADE_MS);

    clearTimer();
    if (shouldContinue && media.length > 1) {
      timer = window.setTimeout(showNext, visibleMs);
    } else if (!shouldContinue && layer.querySelector('video')) {
      timer = window.setTimeout(() => {
        layer.classList.remove('is-active');
        window.setTimeout(() => cleanupLayer(layer), BACKGROUND_FADE_MS);
      }, visibleMs);
    }
  }

  async function showImage(item, layer, shouldContinue = true) {
    try {
      await preloadImage(item.url);
      if (stopped) return;
      cleanupLayer(layer);
      layer.style.backgroundImage = cssUrl(item.url);
      activateLayer(layer, IMAGE_BACKGROUND_MS, shouldContinue);
    } catch {
      if (!stopped && shouldContinue) timer = window.setTimeout(showNext, 400);
    }
  }

  function showVideo(item, layer, shouldContinue = true) {
    cleanupLayer(layer);
    cleanupVideos();

    if (item.posterUrl) layer.style.backgroundImage = cssUrl(item.posterUrl);

    const video = document.createElement('video');
    video.muted = true;
    video.autoplay = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.setAttribute('playsinline', '');
    if (item.posterUrl) video.poster = item.posterUrl;
    video.src = item.url;
    layer.appendChild(video);

    const playAttempt = video.play();
    if (!playAttempt || !playAttempt.then) {
      activateLayer(layer, VIDEO_BACKGROUND_MS, shouldContinue);
      return;
    }

    playAttempt
      .then(() => {
        if (stopped) {
          cleanupLayer(layer);
          return;
        }
        activateLayer(layer, VIDEO_BACKGROUND_MS, shouldContinue);
      })
      .catch(() => {
        cleanupLayer(layer);
        if (item.posterUrl) {
          showImage({ ...item, type: 'IMAGE', url: item.posterUrl }, layer, shouldContinue);
        } else if (shouldContinue) {
          timer = window.setTimeout(showNext, 400);
        }
      });
  }

  function showNext() {
    if (stopped || document.hidden) return;
    const index = pickNextIndex();
    lastMediaIndex = index;
    activeLayerIndex = (activeLayerIndex + 1) % layers.length;
    const layer = layers[activeLayerIndex];
    const item = media[index];
    const shouldContinue = media.length > 1;

    if (item.type === 'VIDEO' && item.url) showVideo(item, layer, shouldContinue);
    else showImage({ ...item, url: item.url || item.posterUrl }, layer, shouldContinue);
  }

  function handleVisibility() {
    if (document.hidden) {
      clearTimer();
      cleanupVideos();
      return;
    }
    if (!stopped && media.length > 1) timer = window.setTimeout(showNext, 800);
  }

  function cleanup() {
    stopped = true;
    clearTimer();
    document.removeEventListener('visibilitychange', handleVisibility);
    layers.forEach((layer) => {
      cleanupLayer(layer);
      layer.remove();
    });
  }

  document.addEventListener('visibilitychange', handleVisibility);
  window.addEventListener('pagehide', cleanup, { once: true });

  return {
    start() {
      showNext();
    },
    cleanup,
  };
}

function setupAlbumBackground(album) {
  if (backgroundController) backgroundController.cleanup();
  backgroundController = null;

  const media = buildAlbumBackgroundMedia(album);
  if (!media.length) return;

  backgroundController = createSharedBackgroundController(el.hero, media, { layerClassName: 'album-bg-layer' });
  backgroundController.start();
}

function render(album) {
  document.title = `${album.name} — Aris Lefkadios`;

  el.label.textContent = album.label || '';
  el.label.classList.toggle('hidden', !album.label);

  el.title.textContent = album.name || 'Συλλογή';

  el.desc.textContent = album.description || '';
  el.desc.classList.toggle('hidden', !album.description);

  const metaText = formatPhotoCount(album.photoCount);
  el.meta.textContent = metaText;
  el.meta.classList.toggle('hidden', !metaText);

  // Background media is rendered by the fade controller; keep the hero itself
  // free of a permanent base image.
  el.hero.style.backgroundImage = '';

  photos = (album.photos || [])
    .map((photo) => ({
      url: mediaUrl(photo.image),
      alt: mediaAlt(photo.image) || photo.caption || album.name,
      caption: photo.caption || '',
      width: photo.image?.width || null,
      height: photo.image?.height || null,
    }))
    .filter((p) => p.url);

  renderGallery();
  setupAlbumBackground(album);
  showState('detail');
}

function renderGallery() {
  el.gallery.textContent = '';

  if (!photos.length) {
    el.empty.classList.remove('hidden');
    el.gallery.classList.add('hidden');
    return;
  }

  el.empty.classList.add('hidden');
  el.gallery.classList.remove('hidden');

  photos.forEach((photo, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'gallery-item';
    button.setAttribute('aria-label', photo.caption || `Φωτογραφία ${index + 1}`);

    const img = document.createElement('img');
    img.src = photo.url;
    img.alt = photo.alt;
    img.loading = 'lazy';
    img.decoding = 'async';
    if (photo.width && photo.height) {
      img.width = photo.width;
      img.height = photo.height;
    }
    button.appendChild(img);

    if (photo.caption) {
      const cap = document.createElement('span');
      cap.className = 'gallery-caption';
      cap.textContent = photo.caption;
      button.appendChild(cap);
    }

    button.addEventListener('click', () => openLightbox(index));
    el.gallery.appendChild(button);
  });
}

// ---------- Lightbox ----------
let lbIndex = 0;

function showLightboxImage() {
  const photo = photos[lbIndex];
  if (!photo) return;
  el.lbImg.src = photo.url;
  el.lbImg.alt = photo.alt;
  el.lbCaption.textContent = photo.caption;
  el.lbCaption.classList.toggle('hidden', !photo.caption);
  el.lbCounter.textContent = `${lbIndex + 1} / ${photos.length}`;
}

function openLightbox(index) {
  lbIndex = index;
  showLightboxImage();
  el.lightbox.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  el.lbClose.focus();
}

function closeLightbox() {
  el.lightbox.classList.add('hidden');
  el.lbImg.removeAttribute('src');
  document.body.style.overflow = '';
}

function step(delta) {
  if (!photos.length) return;
  lbIndex = (lbIndex + delta + photos.length) % photos.length;
  showLightboxImage();
}

el.lbClose.addEventListener('click', closeLightbox);
el.lbPrev.addEventListener('click', () => step(-1));
el.lbNext.addEventListener('click', () => step(1));
// Click on the backdrop (but not the image/buttons) closes.
el.lightbox.addEventListener('click', (e) => {
  if (e.target === el.lightbox) closeLightbox();
});
document.addEventListener('keydown', (e) => {
  if (el.lightbox.classList.contains('hidden')) return;
  if (e.key === 'Escape') closeLightbox();
  else if (e.key === 'ArrowLeft') step(-1);
  else if (e.key === 'ArrowRight') step(1);
});

// ---------- Load ----------
async function load() {
  if (!slug) {
    showState('notfound');
    return;
  }

  try {
    const res = await fetch(`${API_BASE_URL}/public/albums/${encodeURIComponent(slug)}`, {
      headers: { Accept: 'application/json' },
    });

    if (res.status === 404) {
      showState('notfound');
      return;
    }
    if (!res.ok) throw new Error(`Request failed ${res.status}`);

    const album = await res.json();
    render(album);
  } catch (err) {
    console.error('[album] load failed:', err);
    showState('error');
  }
}

load();
