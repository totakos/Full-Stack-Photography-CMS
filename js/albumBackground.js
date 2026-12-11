const BACKGROUND_INTERVAL_MS = 4500;
const BACKGROUND_FADE_MS = 900;

function cssUrl(url) {
  return `url("${String(url).replace(/"/g, '\\"')}")`;
}

function mediaUrl(media) {
  return media && typeof media === 'object' ? media.url || '' : '';
}

function mediaAlt(media) {
  return media && typeof media === 'object' ? media.alt || '' : '';
}

function normalizeBackgroundType(type) {
  return String(type || '').toUpperCase() === 'VIDEO' ? 'VIDEO' : 'IMAGE';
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

export function buildAlbumBackgroundMedia(album) {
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

export function createBackgroundController(host, media = [], options = {}) {
  const layerClassName = options.layerClassName || 'album-bg-layer';
  const shouldRotate = options.rotate !== false;
  const intervalMs = options.intervalMs || BACKGROUND_INTERVAL_MS;
  const fadeMs = options.fadeMs || BACKGROUND_FADE_MS;
  const mediaItems = media.filter((item) => item && (item.url || item.posterUrl));
  const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  if (!host) return { start() {}, show() {}, cleanup() {} };
  host.style.backgroundImage = '';

  function setStaticBackground(item) {
    const url = item?.type === 'VIDEO' ? item.posterUrl : item?.url || item?.posterUrl;
    if (url) host.style.backgroundImage = cssUrl(url);
  }

  if (prefersReducedMotion) {
    return {
      start() {
        setStaticBackground(mediaItems.find((item) => item.type === 'IMAGE' && item.url) || mediaItems[0]);
      },
      show(item) {
        setStaticBackground(item);
      },
      cleanup() {},
    };
  }

  host.querySelectorAll(`.${layerClassName}`).forEach((node) => node.remove());

  const layers = [document.createElement('div'), document.createElement('div')];
  layers.forEach((layer) => {
    layer.className = layerClassName;
    layer.setAttribute('aria-hidden', 'true');
    host.insertBefore(layer, host.firstChild);
  });

  let stopped = false;
  let timer = null;
  let activeLayerIndex = 0;
  let lastMediaIndex = -1;
  let lastShownId = '';
  let requestToken = 0;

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
    if (mediaItems.length === 1) return 0;
    let next = Math.floor(Math.random() * mediaItems.length);
    if (next === lastMediaIndex) next = (next + 1) % mediaItems.length;
    return next;
  }

  function activateLayer(layer, visibleMs, continueRotation) {
    layers.forEach((candidate) => candidate.classList.toggle('is-active', candidate === layer));
    window.setTimeout(() => {
      layers.forEach((candidate) => {
        if (candidate !== layer) cleanupLayer(candidate);
      });
    }, fadeMs);

    clearTimer();
    if (continueRotation) {
      timer = window.setTimeout(showNext, visibleMs);
    } else if (layer.querySelector('video')) {
      timer = window.setTimeout(() => {
        layer.classList.remove('is-active');
        window.setTimeout(() => cleanupLayer(layer), fadeMs);
      }, visibleMs);
    }
  }

  async function showImage(item, layer, continueRotation, token) {
    try {
      await preloadImage(item.url);
      if (stopped || token !== requestToken) return;
      cleanupLayer(layer);
      layer.style.backgroundImage = cssUrl(item.url);
      activateLayer(layer, intervalMs, continueRotation);
    } catch {
      if (!stopped && token === requestToken && continueRotation) timer = window.setTimeout(showNext, 400);
    }
  }

  function showVideo(item, layer, continueRotation, token) {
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
      if (token === requestToken) activateLayer(layer, intervalMs, continueRotation);
      return;
    }

    playAttempt
      .then(() => {
        if (stopped || token !== requestToken) {
          cleanupLayer(layer);
          return;
        }
        activateLayer(layer, intervalMs, continueRotation);
      })
      .catch(() => {
        cleanupLayer(layer);
        if (item.posterUrl) {
          showImage({ ...item, type: 'IMAGE', url: item.posterUrl }, layer, continueRotation, token);
        } else if (token === requestToken && continueRotation) {
          timer = window.setTimeout(showNext, 400);
        }
      });
  }

  function showItem(item, continueRotation) {
    if (!item || stopped) return;
    const id = item.id || `${item.type}:${item.url || item.posterUrl}`;
    if (!continueRotation && id === lastShownId) return;
    lastShownId = id;
    const token = ++requestToken;
    activeLayerIndex = (activeLayerIndex + 1) % layers.length;
    const layer = layers[activeLayerIndex];

    if (item.type === 'VIDEO' && item.url) showVideo(item, layer, continueRotation, token);
    else showImage({ ...item, url: item.url || item.posterUrl }, layer, continueRotation, token);
  }

  function showNext() {
    if (stopped || document.hidden || !mediaItems.length) return;
    const index = pickNextIndex();
    lastMediaIndex = index;
    showItem(mediaItems[index], shouldRotate && mediaItems.length > 1);
  }

  function handleVisibility() {
    if (document.hidden) {
      clearTimer();
      cleanupVideos();
      return;
    }
    if (!stopped && shouldRotate && mediaItems.length > 1) timer = window.setTimeout(showNext, 800);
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
    show(item) {
      clearTimer();
      showItem(item, false);
    },
    cleanup,
  };
}
