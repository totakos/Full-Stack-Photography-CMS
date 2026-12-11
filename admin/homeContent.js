// homeContent.js - admin homepage content editor.
//
// Auth uses the server-side HttpOnly session cookie through adminApiFetch.
// Values are assigned through form controls/textContent only.

import { adminApiFetch as apiFetch } from './api.js';

const HOME_FIELDS = {
  heroOverline: 'home-hero-overline',
  heroTitle: 'home-hero-title',
  heroHighlightedWord: 'home-hero-highlighted-word',
  heroSubtitle: 'home-hero-subtitle',
  heroVideoAssetId: 'home-hero-video-asset-id',
  heroPosterAssetId: 'home-hero-poster-asset-id',
  bioTitle: 'home-bio-title',
  bioQuote: 'home-bio-quote',
  bioText: 'home-bio-text',
  bioPortraitAssetId: 'home-bio-portrait-asset-id',
};

const SETTINGS_FIELDS = {
  brandFirstName: 'home-brand-first-name',
  brandLastName: 'home-brand-last-name',
  contactEmail: 'home-contact-email',
  instagramUrl: 'home-instagram-url',
  behanceUrl: 'home-behance-url',
  footerCopyright: 'home-footer-copyright',
};

function byId(id) {
  return document.getElementById(id);
}

function collectFields(map) {
  return Object.fromEntries(
    Object.entries(map).map(([key, id]) => [key, byId(id)]),
  );
}

function readFields(fields) {
  return Object.fromEntries(
    Object.entries(fields).map(([key, input]) => [key, input?.value ?? '']),
  );
}

function writeFields(fields, data) {
  Object.entries(fields).forEach(([key, input]) => {
    if (input) input.value = data?.[key] ?? '';
  });
}

function mediaLabel(asset) {
  if (!assetUrl(asset)) return 'No asset selected';
  return asset.originalFilename || asset.altText || assetUrl(asset);
}

function assetUrl(asset) {
  return asset?.secureUrl || asset?.url || '';
}

function assetName(asset) {
  return asset?.originalFilename || asset?.altText || asset?.cloudinaryPublicId || asset?.id || 'Untitled image';
}

function assetDimensions(asset) {
  return asset?.width && asset?.height ? `${asset.width} x ${asset.height}` : '';
}

function clearVideoElement(video) {
  if (!video) return;
  video.pause();
  video.removeAttribute('src');
  video.load();
}

function setVideoPreview(video, url) {
  if (!video) return;
  clearVideoElement(video);
  if (!url) {
    video.classList.add('hidden');
    return;
  }
  video.preload = 'metadata';
  video.controls = true;
  video.muted = true;
  video.playsInline = true;
  video.src = url;
  video.load();
  video.classList.remove('hidden');
}

function videoAssetBadge(asset) {
  const badge = document.createElement('span');
  badge.className = 'album-picker-file album-picker-file-video';
  badge.textContent = asset?.format ? asset.format.toUpperCase() : 'VIDEO';
  return badge;
}

function setMediaLink(link, asset) {
  if (!link) return;
  link.textContent = mediaLabel(asset);
  const url = assetUrl(asset);
  if (url) {
    link.href = url;
    link.removeAttribute('aria-disabled');
  } else {
    link.removeAttribute('href');
    link.setAttribute('aria-disabled', 'true');
  }
}

function setPreviewImage(img, asset) {
  if (!img) return;
  const url = assetUrl(asset);
  if (url) {
    img.src = url;
    img.alt = asset.altText || '';
    img.classList.remove('hidden');
  } else {
    img.removeAttribute('src');
    img.alt = '';
    img.classList.add('hidden');
  }
}

export function initHomeContent() {
  const els = {
    form: byId('home-content-form'),
    loading: byId('home-content-loading'),
    error: byId('home-content-error'),
    success: byId('home-content-success'),
    save: byId('home-content-save'),
    heroVideoAssetId: byId('home-hero-video-asset-id'),
    heroVideoPreview: byId('home-hero-video-preview'),
    heroVideoLink: byId('home-hero-video-link'),
    heroVideoSelect: byId('home-hero-video-select'),
    heroVideoRemove: byId('home-hero-video-remove'),
    heroVideoPickerModal: byId('hero-video-picker-modal'),
    heroVideoPickerRefresh: byId('hero-video-picker-refresh'),
    heroVideoPickerLoading: byId('hero-video-picker-loading'),
    heroVideoPickerError: byId('hero-video-picker-error'),
    heroVideoPickerEmpty: byId('hero-video-picker-empty'),
    heroVideoPickerGrid: byId('hero-video-picker-grid'),
    heroPosterAssetId: byId('home-hero-poster-asset-id'),
    heroPosterLink: byId('home-hero-poster-link'),
    heroPosterPreview: byId('home-hero-poster-preview'),
    heroPosterSelect: byId('home-hero-poster-select'),
    heroPosterRemove: byId('home-hero-poster-remove'),
    bioPortraitAssetId: byId('home-bio-portrait-asset-id'),
    bioPortraitLink: byId('home-bio-portrait-link'),
    bioPortraitPreview: byId('home-bio-portrait-preview'),
    bioPortraitSelect: byId('home-bio-portrait-select'),
    bioPortraitRemove: byId('home-bio-portrait-remove'),
    pickerModal: byId('home-media-picker-modal'),
    pickerTitle: byId('home-media-picker-title'),
    pickerRefresh: byId('home-media-picker-refresh'),
    pickerLoading: byId('home-media-picker-loading'),
    pickerError: byId('home-media-picker-error'),
    pickerEmpty: byId('home-media-picker-empty'),
    pickerGrid: byId('home-media-picker-grid'),
  };

  if (!els.form) return { ensureLoaded() {} };

  const homeFields = collectFields(HOME_FIELDS);
  const settingsFields = collectFields(SETTINGS_FIELDS);
  const state = { loaded: false, saving: false, pickerTarget: null, imagesLoaded: false, imageAssets: [] };
  const allControls = Array.from(els.form.elements);

  function setFormDisabled(disabled) {
    allControls.forEach((control) => {
      control.disabled = disabled;
    });
  }

  function showLoading(show) {
    els.loading.classList.toggle('hidden', !show);
  }

  function showError(message) {
    els.error.textContent = message || 'Could not load home content. Try again.';
    els.error.classList.remove('hidden');
  }

  function clearError() {
    els.error.textContent = '';
    els.error.classList.add('hidden');
  }

  function showSuccess(message) {
    els.success.textContent = message;
    els.success.classList.remove('hidden');
  }

  function clearSuccess() {
    els.success.textContent = '';
    els.success.classList.add('hidden');
  }

  function targetConfig(target) {
    if (target === 'heroPoster') {
      return {
        title: 'Select hero poster image',
        field: els.heroPosterAssetId,
        link: els.heroPosterLink,
        preview: els.heroPosterPreview,
      };
    }
    return {
      title: 'Select bio portrait image',
      field: els.bioPortraitAssetId,
      link: els.bioPortraitLink,
      preview: els.bioPortraitPreview,
    };
  }

  function setLinkedImage(target, asset) {
    const config = targetConfig(target);
    if (config.field) config.field.value = asset?.id ?? '';
    setMediaLink(config.link, asset);
    setPreviewImage(config.preview, asset);
    clearSuccess();
  }

  function showPickerState(which) {
    els.pickerLoading.classList.toggle('hidden', which !== 'loading');
    els.pickerError.classList.toggle('hidden', which !== 'error');
    els.pickerEmpty.classList.toggle('hidden', which !== 'empty');
    els.pickerGrid.classList.toggle('hidden', which !== 'grid');
  }

  function selectedIdForPicker() {
    if (!state.pickerTarget) return '';
    return targetConfig(state.pickerTarget).field?.value ?? '';
  }

  function renderPickerGrid(items) {
    els.pickerGrid.textContent = '';
    if (!items.length) {
      showPickerState('empty');
      return;
    }

    const selectedId = selectedIdForPicker();
    items.forEach((asset) => {
      const li = document.createElement('li');
      li.className = 'home-picker-item';
      if (asset.id === selectedId) li.classList.add('is-selected');

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'home-picker-button';

      const img = document.createElement('img');
      img.src = assetUrl(asset);
      img.alt = asset.altText || assetName(asset);
      img.loading = 'lazy';

      const name = document.createElement('span');
      name.className = 'home-picker-name';
      name.textContent = assetName(asset);

      const meta = document.createElement('span');
      meta.className = 'home-picker-meta';
      meta.textContent = assetDimensions(asset);

      button.append(img, name, meta);
      button.addEventListener('click', () => {
        if (!state.pickerTarget) return;
        setLinkedImage(state.pickerTarget, asset);
        closePicker();
      });
      li.appendChild(button);
      els.pickerGrid.appendChild(li);
    });

    showPickerState('grid');
  }

  async function loadPickerImages({ force = false } = {}) {
    if (state.imagesLoaded && !force) {
      renderPickerGrid(state.imageAssets);
      return;
    }

    showPickerState('loading');
    els.pickerError.textContent = '';

    try {
      const data = await apiFetch('/admin/media?type=IMAGE&page=1&pageSize=100');
      state.imageAssets = data.items || [];
      state.imagesLoaded = true;
      renderPickerGrid(state.imageAssets);
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[homeContent] media picker failed:', err);
        els.pickerError.textContent = err.message || 'Could not load images.';
        showPickerState('error');
      }
    }
  }

  function openPicker(target) {
    state.pickerTarget = target;
    els.pickerTitle.textContent = targetConfig(target).title;
    els.pickerModal.classList.remove('hidden');
    loadPickerImages({ force: true });
  }

  function closePicker() {
    els.pickerModal.classList.add('hidden');
    state.pickerTarget = null;
  }

  // ---- Hero video selector (VIDEO assets) ----
  function setHeroVideo(asset) {
    if (els.heroVideoAssetId) els.heroVideoAssetId.value = asset?.id ?? '';
    const url = assetUrl(asset);
    if (url) {
      setVideoPreview(els.heroVideoPreview, url);
    } else {
      setVideoPreview(els.heroVideoPreview, '');
    }
    setMediaLink(els.heroVideoLink, asset);
    clearSuccess();
  }

  function showHeroVideoPickerState(which) {
    els.heroVideoPickerLoading.classList.toggle('hidden', which !== 'loading');
    els.heroVideoPickerError.classList.toggle('hidden', which !== 'error');
    els.heroVideoPickerEmpty.classList.toggle('hidden', which !== 'empty');
    els.heroVideoPickerGrid.classList.toggle('hidden', which !== 'grid');
  }

  function renderHeroVideoPicker(items) {
    els.heroVideoPickerGrid.textContent = '';
    if (!items.length) {
      showHeroVideoPickerState('empty');
      return;
    }
    const selectedId = els.heroVideoAssetId?.value ?? '';
    items.forEach((asset) => {
      const li = document.createElement('li');
      li.className = 'album-picker-item';
      if (asset.id === selectedId) li.classList.add('is-selected');

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'album-picker-button';

      const name = document.createElement('span');
      name.className = 'album-picker-name';
      name.textContent = assetName(asset);

      const meta = document.createElement('span');
      meta.className = 'album-picker-meta';
      meta.textContent = asset.format ? asset.format.toUpperCase() : 'VIDEO';

      button.append(videoAssetBadge(asset), name, meta);
      button.addEventListener('click', () => {
        setHeroVideo(asset);
        closeHeroVideoPicker();
      });
      li.appendChild(button);
      els.heroVideoPickerGrid.appendChild(li);
    });
    showHeroVideoPickerState('grid');
  }

  async function loadHeroVideoAssets() {
    showHeroVideoPickerState('loading');
    els.heroVideoPickerError.textContent = '';
    try {
      const data = await apiFetch('/admin/media?type=VIDEO&page=1&pageSize=100');
      renderHeroVideoPicker(data.items || []);
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[homeContent] hero video picker failed:', err);
        els.heroVideoPickerError.textContent = err.message || 'Could not load videos.';
        showHeroVideoPickerState('error');
      }
    }
  }

  function openHeroVideoPicker() {
    els.heroVideoPickerModal.classList.remove('hidden');
    loadHeroVideoAssets();
  }
  function closeHeroVideoPicker() {
    els.heroVideoPickerModal.classList.add('hidden');
  }

  function render(data) {
    writeFields(homeFields, data.homeContent);
    writeFields(settingsFields, data.siteSettings);
    setHeroVideo(data.media?.heroVideo);
    setLinkedImage('heroPoster', data.media?.heroPosterAsset ?? data.media?.heroPoster);
    setLinkedImage('bioPortrait', data.media?.bioPortraitAsset ?? data.media?.bioPortrait);
  }

  function payload() {
    return {
      homeContent: readFields(homeFields),
      siteSettings: readFields(settingsFields),
    };
  }

  async function load() {
    showLoading(true);
    clearError();
    clearSuccess();
    setFormDisabled(true);

    try {
      const data = await apiFetch('/admin/home-content');
      render(data);
      state.loaded = true;
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[homeContent] load failed:', err);
        showError(err.message);
      }
    } finally {
      showLoading(false);
      setFormDisabled(false);
    }
  }

  async function save(event) {
    event.preventDefault();
    if (state.saving) return;
    if (!els.form.reportValidity()) return;

    state.saving = true;
    clearError();
    clearSuccess();
    setFormDisabled(true);
    els.save.textContent = 'Saving...';

    try {
      const data = await apiFetch('/admin/home-content', {
        method: 'PUT',
        body: JSON.stringify(payload()),
      });
      render(data);
      state.loaded = true;
      showSuccess('Saved successfully.');
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[homeContent] save failed:', err);
        showError(err.message || 'Could not save home content. Try again.');
      }
    } finally {
      state.saving = false;
      els.save.textContent = 'Save changes';
      setFormDisabled(false);
    }
  }

  els.form.addEventListener('submit', save);
  els.form.addEventListener('input', () => {
    clearSuccess();
  });
  els.heroPosterSelect.addEventListener('click', () => openPicker('heroPoster'));
  els.bioPortraitSelect.addEventListener('click', () => openPicker('bioPortrait'));
  els.heroPosterRemove.addEventListener('click', () => setLinkedImage('heroPoster', null));
  els.bioPortraitRemove.addEventListener('click', () => setLinkedImage('bioPortrait', null));
  els.heroVideoSelect.addEventListener('click', openHeroVideoPicker);
  els.heroVideoRemove.addEventListener('click', () => setHeroVideo(null));
  els.heroVideoPickerRefresh.addEventListener('click', loadHeroVideoAssets);
  els.heroVideoPickerModal.querySelectorAll('[data-hero-video-picker-close]').forEach((node) => {
    node.addEventListener('click', closeHeroVideoPicker);
  });
  els.pickerRefresh.addEventListener('click', () => loadPickerImages({ force: true }));
  els.pickerModal.querySelectorAll('[data-home-picker-close]').forEach((node) => {
    node.addEventListener('click', closePicker);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (!els.pickerModal.classList.contains('hidden')) closePicker();
    if (!els.heroVideoPickerModal.classList.contains('hidden')) closeHeroVideoPicker();
  });

  function ensureLoaded() {
    if (!state.loaded) load();
  }

  return { ensureLoaded };
}
