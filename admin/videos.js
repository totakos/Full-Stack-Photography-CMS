// videos.js - admin Videos / Films manager.
//
// Auth via the HttpOnly admin session cookie through adminApiFetch. All
// server-provided text is inserted with textContent/attributes only.

import { adminApiFetch as apiFetch } from './api.js';

function byId(id) {
  return document.getElementById(id);
}
function assetUrl(asset) {
  return asset?.url || asset?.secureUrl || '';
}
function assetName(asset) {
  return asset?.originalFilename || asset?.altText || asset?.id || 'Untitled asset';
}
function dimensions(asset) {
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
  const badgeEl = document.createElement('span');
  badgeEl.className = 'album-picker-file album-picker-file-video';
  badgeEl.textContent = asset?.format ? asset.format.toUpperCase() : 'VIDEO';
  return badgeEl;
}
function slugify(value) {
  const slug = String(value)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
  return slug || 'video';
}

export function initVideos() {
  const els = {
    root: byId('videos-manager'),
    refresh: byId('videos-refresh'),
    create: byId('video-create'),
    loading: byId('videos-loading'),
    empty: byId('videos-empty'),
    error: byId('videos-error'),
    success: byId('videos-success'),
    list: byId('videos-list'),
    form: byId('video-form'),
    mode: byId('video-form-mode'),
    formTitle: byId('video-form-title'),
    cancel: byId('video-cancel'),
    id: byId('video-id'),
    title: byId('video-title'),
    slug: byId('video-slug'),
    description: byId('video-description'),
    orderIndex: byId('video-order-index'),
    isPublished: byId('video-is-published'),
    assetId: byId('video-asset-id'),
    assetPreview: byId('video-asset-preview'),
    assetLink: byId('video-asset-link'),
    assetSelect: byId('video-asset-select'),
    assetRemove: byId('video-asset-remove'),
    posterAssetId: byId('video-poster-asset-id'),
    posterPreview: byId('video-poster-preview'),
    posterLink: byId('video-poster-link'),
    posterSelect: byId('video-poster-select'),
    posterRemove: byId('video-poster-remove'),
    save: byId('video-save'),
    delete: byId('video-delete'),
    // picker
    pickerModal: byId('video-picker-modal'),
    pickerTitle: byId('video-picker-title'),
    pickerRefresh: byId('video-picker-refresh'),
    pickerLoading: byId('video-picker-loading'),
    pickerError: byId('video-picker-error'),
    pickerEmpty: byId('video-picker-empty'),
    pickerGrid: byId('video-picker-grid'),
  };

  if (!els.root) return { ensureLoaded() {} };

  const state = { loaded: false, videos: [], currentId: null, slugTouched: false, saving: false, pickerTarget: null };
  const formControls = Array.from(els.form.elements);

  function clearMessages() {
    els.error.textContent = '';
    els.error.classList.add('hidden');
    els.success.textContent = '';
    els.success.classList.add('hidden');
  }
  function showError(message) {
    els.error.textContent = message || 'Something went wrong.';
    els.error.classList.remove('hidden');
  }
  function showSuccess(message) {
    els.success.textContent = message;
    els.success.classList.remove('hidden');
  }
  function setFormDisabled(disabled) {
    formControls.forEach((control) => { control.disabled = disabled; });
  }
  function showListState(which) {
    els.loading.classList.toggle('hidden', which !== 'loading');
    els.empty.classList.toggle('hidden', which !== 'empty');
    els.list.classList.toggle('hidden', which !== 'list');
  }

  function setVideoAsset(asset) {
    els.assetId.value = asset?.id || '';
    const url = assetUrl(asset);
    if (url) {
      setVideoPreview(els.assetPreview, url);
      els.assetLink.href = url;
      els.assetLink.textContent = assetName(asset);
      els.assetLink.removeAttribute('aria-disabled');
    } else {
      setVideoPreview(els.assetPreview, '');
      els.assetLink.removeAttribute('href');
      els.assetLink.textContent = 'No video selected';
      els.assetLink.setAttribute('aria-disabled', 'true');
    }
    clearMessages();
  }

  function setPosterAsset(asset) {
    els.posterAssetId.value = asset?.id || '';
    const url = assetUrl(asset);
    if (url) {
      els.posterPreview.src = url;
      els.posterPreview.alt = asset.altText || assetName(asset);
      els.posterPreview.classList.remove('hidden');
      els.posterLink.href = url;
      els.posterLink.textContent = assetName(asset);
      els.posterLink.removeAttribute('aria-disabled');
    } else {
      els.posterPreview.removeAttribute('src');
      els.posterPreview.alt = '';
      els.posterPreview.classList.add('hidden');
      els.posterLink.removeAttribute('href');
      els.posterLink.textContent = 'No poster selected';
      els.posterLink.setAttribute('aria-disabled', 'true');
    }
    clearMessages();
  }

  function renderForm(video = null) {
    state.currentId = video?.id || null;
    state.slugTouched = Boolean(video);
    els.mode.textContent = video ? 'Edit' : 'Create';
    els.formTitle.textContent = video ? video.title : 'New Video';
    els.id.value = video?.id || '';
    els.title.value = video?.title || '';
    els.slug.value = video?.slug || '';
    els.description.value = video?.description || '';
    els.orderIndex.value = String(video?.orderIndex ?? state.videos.length);
    els.isPublished.checked = Boolean(video?.isPublished);
    els.delete.classList.toggle('hidden', !video);
    setVideoAsset(video?.video || null);
    setPosterAsset(video?.poster || null);
  }

  function badge(text, kind) {
    const span = document.createElement('span');
    span.className = `album-badge album-badge-${kind}`;
    span.textContent = text;
    return span;
  }

  function renderList() {
    els.list.textContent = '';
    if (!state.videos.length) {
      showListState('empty');
      return;
    }

    state.videos.forEach((video, index) => {
      const li = document.createElement('li');
      li.className = 'album-row';
      if (video.id === state.currentId) li.classList.add('is-active');

      const main = document.createElement('div');
      main.className = 'album-row-main';

      const title = document.createElement('button');
      title.type = 'button';
      title.className = 'album-row-title';
      title.textContent = video.title;
      title.addEventListener('click', () => editVideo(video.id));

      const meta = document.createElement('span');
      meta.className = 'album-row-meta';
      meta.textContent = `${video.slug} / order ${video.orderIndex}`;

      const flags = document.createElement('div');
      flags.className = 'album-row-flags';
      flags.append(badge(video.isPublished ? 'Published' : 'Draft', video.isPublished ? 'published' : 'draft'));

      main.append(title, meta, flags);

      const actions = document.createElement('div');
      actions.className = 'album-row-actions';

      const up = document.createElement('button');
      up.type = 'button';
      up.className = 'admin-btn admin-btn-ghost';
      up.textContent = 'Up';
      up.disabled = index === 0;
      up.addEventListener('click', () => moveVideo(video.id, -1));

      const down = document.createElement('button');
      down.type = 'button';
      down.className = 'admin-btn admin-btn-ghost';
      down.textContent = 'Down';
      down.disabled = index === state.videos.length - 1;
      down.addEventListener('click', () => moveVideo(video.id, 1));

      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'admin-btn admin-btn-ghost';
      edit.textContent = 'Edit';
      edit.addEventListener('click', () => editVideo(video.id));

      actions.append(up, down, edit);
      li.append(main, actions);
      els.list.appendChild(li);
    });

    showListState('list');
  }

  function syncCurrentForm() {
    if (!state.currentId) return;
    const video = state.videos.find((item) => item.id === state.currentId);
    if (video) renderForm(video);
  }

  async function load() {
    clearMessages();
    showListState('loading');
    try {
      const data = await apiFetch('/admin/videos');
      state.videos = data.items || [];
      state.loaded = true;
      renderList();
      if (!state.currentId) renderForm();
      else syncCurrentForm();
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[videos] load failed:', err);
        showListState('empty');
        showError(err.message || 'Could not load videos.');
      }
    }
  }

  function editVideo(id) {
    const video = state.videos.find((item) => item.id === id);
    if (!video) return;
    renderForm(video);
    renderList();
  }

  function payload() {
    const orderIndex = Number.parseInt(els.orderIndex.value || String(state.videos.length), 10);
    return {
      title: els.title.value.trim(),
      slug: els.slug.value.trim(),
      description: els.description.value.trim(),
      videoAssetId: els.assetId.value || '',
      posterAssetId: els.posterAssetId.value || null,
      orderIndex: Number.isFinite(orderIndex) ? orderIndex : state.videos.length,
      isPublished: els.isPublished.checked,
    };
  }

  async function save(event) {
    event.preventDefault();
    if (state.saving) return;
    if (!els.form.reportValidity()) return;
    if (!els.assetId.value) {
      showError('Select a video asset first.');
      return;
    }

    state.saving = true;
    clearMessages();
    setFormDisabled(true);
    els.save.textContent = 'Saving...';

    try {
      const id = els.id.value;
      const data = await apiFetch(id ? `/admin/videos/${encodeURIComponent(id)}` : '/admin/videos', {
        method: id ? 'PUT' : 'POST',
        body: JSON.stringify(payload()),
      });
      showSuccess('Video saved.');
      await load();
      editVideo(data.video.id);
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[videos] save failed:', err);
        showError(err.message || 'Could not save video.');
      }
    } finally {
      state.saving = false;
      els.save.textContent = 'Save video';
      setFormDisabled(false);
    }
  }

  async function deleteCurrent() {
    const id = els.id.value;
    if (!id) return;
    const video = state.videos.find((item) => item.id === id);
    if (!window.confirm(`Delete "${video?.title || 'this video'}"?`)) return;

    clearMessages();
    try {
      await apiFetch(`/admin/videos/${encodeURIComponent(id)}`, { method: 'DELETE' });
      showSuccess('Video deleted.');
      state.currentId = null;
      renderForm();
      await load();
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[videos] delete failed:', err);
        showError(err.message || 'Could not delete video.');
      }
    }
  }

  async function moveVideo(id, direction) {
    const index = state.videos.findIndex((video) => video.id === id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= state.videos.length) return;

    clearMessages();
    const ordered = [...state.videos];
    [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
    const items = ordered.map((video, orderIndex) => ({ id: video.id, orderIndex }));

    try {
      const data = await apiFetch('/admin/videos/reorder', {
        method: 'PATCH',
        body: JSON.stringify({ items }),
      });
      state.videos = data.items || [];
      renderList();
      syncCurrentForm();
      showSuccess('Video order saved.');
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[videos] reorder failed:', err);
        showError(err.message || 'Could not reorder videos.');
      }
    }
  }

  // ---- picker (video asset or poster image) ----
  function showPickerState(which) {
    els.pickerLoading.classList.toggle('hidden', which !== 'loading');
    els.pickerError.classList.toggle('hidden', which !== 'error');
    els.pickerEmpty.classList.toggle('hidden', which !== 'empty');
    els.pickerGrid.classList.toggle('hidden', which !== 'grid');
  }

  function renderPicker(items) {
    els.pickerGrid.textContent = '';
    if (!items.length) {
      showPickerState('empty');
      return;
    }

    const isVideo = state.pickerTarget === 'video';
    items.forEach((asset) => {
      const li = document.createElement('li');
      li.className = 'album-picker-item';

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'album-picker-button';

      if (isVideo) {
        button.appendChild(videoAssetBadge(asset));
      } else {
        const img = document.createElement('img');
        img.src = assetUrl(asset);
        img.alt = asset.altText || assetName(asset);
        img.loading = 'lazy';
        button.appendChild(img);
      }

      const name = document.createElement('span');
      name.className = 'album-picker-name';
      name.textContent = assetName(asset);

      const meta = document.createElement('span');
      meta.className = 'album-picker-meta';
      meta.textContent = isVideo ? (asset.format ? asset.format.toUpperCase() : 'VIDEO') : dimensions(asset);

      button.append(name, meta);
      button.addEventListener('click', () => {
        if (isVideo) setVideoAsset(asset);
        else setPosterAsset(asset);
        closePicker();
      });
      li.appendChild(button);
      els.pickerGrid.appendChild(li);
    });

    showPickerState('grid');
  }

  async function loadPickerAssets() {
    showPickerState('loading');
    els.pickerError.textContent = '';
    const type = state.pickerTarget === 'video' ? 'VIDEO' : 'IMAGE';
    try {
      const data = await apiFetch(`/admin/media?type=${type}&page=1&pageSize=100`);
      renderPicker(data.items || []);
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[videos] picker failed:', err);
        els.pickerError.textContent = err.message || 'Could not load assets.';
        showPickerState('error');
      }
    }
  }

  function openPicker(target) {
    state.pickerTarget = target;
    els.pickerTitle.textContent = target === 'video' ? 'Select video asset' : 'Select poster image';
    els.pickerModal.classList.remove('hidden');
    loadPickerAssets();
  }
  function closePicker() {
    els.pickerModal.classList.add('hidden');
    state.pickerTarget = null;
  }

  // ---- events ----
  els.refresh.addEventListener('click', load);
  els.create.addEventListener('click', () => {
    state.currentId = null;
    renderForm();
    renderList();
    els.title.focus();
  });
  els.cancel.addEventListener('click', () => {
    state.currentId = null;
    renderForm();
    renderList();
  });
  els.form.addEventListener('submit', save);
  els.delete.addEventListener('click', deleteCurrent);
  els.assetSelect.addEventListener('click', () => openPicker('video'));
  els.assetRemove.addEventListener('click', () => setVideoAsset(null));
  els.posterSelect.addEventListener('click', () => openPicker('poster'));
  els.posterRemove.addEventListener('click', () => setPosterAsset(null));
  els.pickerRefresh.addEventListener('click', loadPickerAssets);
  els.pickerModal.querySelectorAll('[data-video-picker-close]').forEach((node) => {
    node.addEventListener('click', closePicker);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !els.pickerModal.classList.contains('hidden')) closePicker();
  });
  els.title.addEventListener('input', () => {
    if (!state.slugTouched) els.slug.value = slugify(els.title.value);
  });
  els.slug.addEventListener('input', () => { state.slugTouched = true; });
  els.form.addEventListener('input', clearMessages);

  function ensureLoaded() {
    if (!state.loaded) load();
  }

  return { ensureLoaded };
}
