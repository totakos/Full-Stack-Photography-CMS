// albumEditorPhotos.js - inline gallery photo management in the album editor.
//
// Uses existing APIs only:
// - POST /admin/media/upload for direct image uploads
// - POST /admin/albums/:albumId/photos to attach uploaded/existing assets
// - PATCH /admin/albums/:albumId/photos/reorder for ordering

import { adminApiFetch as apiFetch, adminApiUpload } from './api.js';

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function byId(id) {
  return document.getElementById(id);
}

function assetUrl(asset) {
  return asset?.url || asset?.secureUrl || '';
}

function assetName(asset) {
  return asset?.originalFilename || asset?.altText || asset?.id || 'Image';
}

function dimensions(asset) {
  return asset?.width && asset?.height ? `${asset.width} x ${asset.height}` : '';
}

function formatBytes(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return 'Unknown size';
  const units = ['B', 'KB', 'MB', 'GB'];
  let size = value;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit += 1;
  }
  return `${size.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}

function validateImage(file) {
  if (!file) return 'Choose an image first.';
  if (!IMAGE_TYPES.has(file.type)) return 'Use a JPG, PNG or WebP image.';
  if (file.size > MAX_IMAGE_BYTES) return 'Image must be 10MB or smaller.';
  return '';
}

function makeUploadJob(file, index) {
  const error = validateImage(file);
  return {
    id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2)}`,
    file,
    progress: 0,
    status: error ? 'error' : 'queued',
    message: error || 'Queued',
  };
}

export function initAlbumEditorPhotos(options = {}) {
  const onChange = typeof options.onChange === 'function' ? options.onChange : () => {};

  const els = {
    root: byId('album-editor-photos-card'),
    refresh: byId('album-editor-photos-refresh'),
    add: byId('album-editor-photos-add'),
    dropzone: byId('album-editor-photos-dropzone'),
    fileInput: byId('album-editor-photos-file-input'),
    choose: byId('album-editor-photos-choose'),
    uploadQueue: byId('album-editor-photos-upload-queue'),
    unsaved: byId('album-editor-photos-unsaved'),
    loading: byId('album-editor-photos-loading'),
    empty: byId('album-editor-photos-empty'),
    error: byId('album-editor-photos-error'),
    success: byId('album-editor-photos-success'),
    list: byId('album-editor-photos-list'),
    pickerModal: byId('album-photo-picker-modal'),
    pickerRefresh: byId('album-photo-picker-refresh'),
    pickerLoading: byId('album-photo-picker-loading'),
    pickerError: byId('album-photo-picker-error'),
    pickerEmpty: byId('album-photo-picker-empty'),
    pickerGrid: byId('album-photo-picker-grid'),
  };

  if (!els.root) return { setAlbum() {}, focus() {} };

  const state = {
    albumId: null,
    albumTitle: '',
    loadedAlbumId: null,
    photos: [],
    busy: false,
    uploadJobs: [],
  };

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

  function showState(which) {
    els.unsaved.classList.toggle('hidden', which !== 'unsaved');
    els.loading.classList.toggle('hidden', which !== 'loading');
    els.empty.classList.toggle('hidden', which !== 'empty');
    els.list.classList.toggle('hidden', which !== 'list');
  }

  function setControlsEnabled(enabled) {
    const disabled = !enabled || state.busy;
    els.add.disabled = disabled;
    els.refresh.disabled = disabled;
    els.choose.disabled = disabled;
    els.fileInput.disabled = disabled;
    els.dropzone.classList.toggle('is-disabled', disabled);
  }

  function badge(text, kind) {
    const span = document.createElement('span');
    span.className = `album-badge album-badge-${kind}`;
    span.textContent = text;
    return span;
  }

  function renderUploadQueue() {
    els.uploadQueue.textContent = '';
    els.uploadQueue.classList.toggle('hidden', state.uploadJobs.length === 0);
    els.dropzone.classList.toggle('has-file', state.uploadJobs.length > 0);

    state.uploadJobs.forEach((job) => {
      const item = document.createElement('li');
      item.className = `album-upload-item is-${job.status}`;

      const main = document.createElement('div');
      main.className = 'album-upload-item-main';

      const name = document.createElement('span');
      name.className = 'album-upload-item-name';
      name.textContent = job.file.name || 'Untitled file';

      const meta = document.createElement('span');
      meta.className = 'album-upload-item-meta';
      meta.textContent = formatBytes(job.file.size);

      const status = document.createElement('span');
      status.className = 'album-upload-item-status';
      status.textContent = job.message;

      const progress = document.createElement('div');
      progress.className = 'album-upload-item-progress';
      const bar = document.createElement('span');
      bar.style.width = `${Math.max(0, Math.min(100, job.progress))}%`;
      progress.appendChild(bar);

      main.append(name, meta);
      item.append(main, status, progress);
      els.uploadQueue.appendChild(item);
    });
  }

  function updateJob(job, updates) {
    Object.assign(job, updates);
    renderUploadQueue();
  }

  function renderPhotos() {
    els.list.textContent = '';
    if (!state.albumId) {
      showState('unsaved');
      setControlsEnabled(false);
      return;
    }
    setControlsEnabled(true);

    if (!state.photos.length) {
      showState('empty');
      return;
    }

    state.photos.forEach((photo, index) => {
      const li = document.createElement('li');
      li.className = 'album-editor-photo-item';

      const thumb = document.createElement('div');
      thumb.className = 'album-editor-photo-thumb';
      const url = assetUrl(photo.asset);
      if (url) {
        const img = document.createElement('img');
        img.src = url;
        img.alt = photo.altText || photo.asset?.altText || '';
        img.loading = 'lazy';
        thumb.appendChild(img);
      } else {
        const placeholder = document.createElement('span');
        placeholder.textContent = 'Image';
        thumb.appendChild(placeholder);
      }

      const main = document.createElement('div');
      main.className = 'album-background-main';

      const title = document.createElement('span');
      title.className = 'album-background-title';
      title.textContent = assetName(photo.asset);

      const meta = document.createElement('span');
      meta.className = 'album-background-meta';
      meta.textContent = `#${index + 1}${dimensions(photo.asset) ? ` / ${dimensions(photo.asset)}` : ''}`;

      const flags = document.createElement('div');
      flags.className = 'album-row-flags';
      flags.appendChild(badge(photo.isPublished ? 'Published' : 'Hidden', photo.isPublished ? 'published' : 'draft'));

      main.append(title, meta, flags);

      const actions = document.createElement('div');
      actions.className = 'album-background-actions';

      const up = document.createElement('button');
      up.type = 'button';
      up.className = 'admin-btn admin-btn-ghost';
      up.textContent = 'Up';
      up.disabled = index === 0 || state.busy;
      up.addEventListener('click', () => movePhoto(photo.id, -1));

      const down = document.createElement('button');
      down.type = 'button';
      down.className = 'admin-btn admin-btn-ghost';
      down.textContent = 'Down';
      down.disabled = index === state.photos.length - 1 || state.busy;
      down.addEventListener('click', () => movePhoto(photo.id, 1));

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'admin-btn admin-btn-danger';
      remove.textContent = 'Remove';
      remove.disabled = state.busy;
      remove.addEventListener('click', () => removePhoto(photo));

      actions.append(up, down, remove);
      li.append(thumb, main, actions);
      els.list.appendChild(li);
    });

    showState('list');
  }

  async function load({ force = false } = {}) {
    if (!state.albumId) {
      renderPhotos();
      return;
    }
    if (!force && state.loadedAlbumId === state.albumId) {
      renderPhotos();
      return;
    }

    clearMessages();
    showState('loading');
    try {
      const data = await apiFetch(`/admin/albums/${encodeURIComponent(state.albumId)}/photos`);
      state.photos = data.items || [];
      state.loadedAlbumId = state.albumId;
      renderPhotos();
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[album-editor-photos] load failed:', err);
        showState('empty');
        showError(err.message || 'Could not load gallery photos.');
      }
    }
  }

  async function attachPhoto(assetId) {
    await apiFetch(`/admin/albums/${encodeURIComponent(state.albumId)}/photos`, {
      method: 'POST',
      body: JSON.stringify({ assetId }),
    });
  }

  async function addPhoto(asset, button, nameEl) {
    if (!state.albumId || state.busy) return;
    state.busy = true;
    button.disabled = true;
    const original = nameEl.textContent;
    nameEl.textContent = 'Adding...';
    clearMessages();

    try {
      await attachPhoto(asset.id);
      nameEl.textContent = 'Added';
      button.classList.add('is-selected');
      showSuccess('Photo added.');
      state.loadedAlbumId = null;
      await load({ force: true });
      onChange();
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[album-editor-photos] add failed:', err);
        nameEl.textContent = original;
        button.disabled = false;
        showError(err.message || 'Could not add photo.');
      }
    } finally {
      state.busy = false;
      renderPhotos();
    }
  }

  async function removePhoto(photo) {
    if (state.busy) return;
    if (!window.confirm(`Remove "${assetName(photo.asset)}" from this album?`)) return;

    state.busy = true;
    clearMessages();
    try {
      await apiFetch(`/admin/photos/${encodeURIComponent(photo.id)}`, { method: 'DELETE' });
      showSuccess('Photo removed.');
      state.loadedAlbumId = null;
      await load({ force: true });
      onChange();
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[album-editor-photos] remove failed:', err);
        showError(err.message || 'Could not remove photo.');
      }
    } finally {
      state.busy = false;
      renderPhotos();
    }
  }

  async function movePhoto(photoId, direction) {
    const index = state.photos.findIndex((photo) => photo.id === photoId);
    const target = index + direction;
    if (state.busy || index < 0 || target < 0 || target >= state.photos.length) return;

    state.busy = true;
    clearMessages();
    const ordered = [...state.photos];
    [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
    const items = ordered.map((photo, orderIndex) => ({ id: photo.id, orderIndex }));

    try {
      const data = await apiFetch(`/admin/albums/${encodeURIComponent(state.albumId)}/photos/reorder`, {
        method: 'PATCH',
        body: JSON.stringify({ items }),
      });
      state.photos = data.items || [];
      state.loadedAlbumId = state.albumId;
      renderPhotos();
      showSuccess('Photo order saved.');
      onChange();
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[album-editor-photos] reorder failed:', err);
        showError(err.message || 'Could not reorder photos.');
      }
    } finally {
      state.busy = false;
      renderPhotos();
    }
  }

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

    const selectedAssetIds = new Set(state.photos.map((photo) => photo.assetId));
    items.forEach((asset) => {
      const li = document.createElement('li');
      li.className = 'album-picker-item';
      if (selectedAssetIds.has(asset.id)) li.classList.add('is-selected');

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'album-picker-button';
      button.disabled = selectedAssetIds.has(asset.id);

      const img = document.createElement('img');
      img.src = assetUrl(asset);
      img.alt = asset.altText || assetName(asset);
      img.loading = 'lazy';

      const name = document.createElement('span');
      name.className = 'album-picker-name';
      name.textContent = selectedAssetIds.has(asset.id) ? 'Already selected' : assetName(asset);

      const meta = document.createElement('span');
      meta.className = 'album-picker-meta';
      meta.textContent = dimensions(asset);

      button.append(img, name, meta);
      button.addEventListener('click', () => addPhoto(asset, button, name));
      li.appendChild(button);
      els.pickerGrid.appendChild(li);
    });

    showPickerState('grid');
  }

  async function loadPickerImages() {
    showPickerState('loading');
    els.pickerError.textContent = '';
    try {
      const data = await apiFetch('/admin/media?type=IMAGE&page=1&pageSize=100');
      renderPicker(data.items || []);
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[album-editor-photos] picker load failed:', err);
        els.pickerError.textContent = err.message || 'Could not load Collection images.';
        showPickerState('error');
      }
    }
  }

  function openPicker() {
    if (!state.albumId || state.busy) return;
    els.pickerModal.classList.remove('hidden');
    loadPickerImages();
  }

  function closePicker() {
    els.pickerModal.classList.add('hidden');
  }

  async function uploadFiles(fileList) {
    if (!state.albumId || state.busy) return;

    clearMessages();
    const files = Array.from(fileList || []).filter(Boolean);
    if (!files.length) {
      showError('Choose one or more images first.');
      return;
    }

    state.uploadJobs = files.map(makeUploadJob);
    renderUploadQueue();
    const validJobs = state.uploadJobs.filter((job) => job.status !== 'error');
    let uploaded = 0;
    let failed = state.uploadJobs.length - validJobs.length;

    if (!validJobs.length) {
      showError('No valid images to upload.');
      els.fileInput.value = '';
      return;
    }

    state.busy = true;
    setControlsEnabled(false);

    try {
      for (const job of validJobs) {
        updateJob(job, { status: 'uploading', message: 'Uploading...', progress: 0 });

        const formData = new FormData();
        formData.append('file', job.file);
        formData.append('type', 'IMAGE');
        formData.append('altText', '');

        try {
          const data = await adminApiUpload('/admin/media/upload', formData, (percent) => {
            updateJob(job, {
              progress: percent,
              message: percent >= 100 ? 'Attaching...' : 'Uploading...',
            });
          });
          if (!data?.media?.id) throw new Error('Upload completed but no media asset was returned.');
          await attachPhoto(data.media.id);
          uploaded += 1;
          updateJob(job, { status: 'success', message: 'Attached', progress: 100 });
        } catch (err) {
          if (err.message === 'unauthorized') return;
          failed += 1;
          console.error('[album-editor-photos] upload failed:', err);
          updateJob(job, { status: 'error', message: err.message || 'Upload failed.', progress: 0 });
        }
      }
    } finally {
      state.busy = false;
      els.fileInput.value = '';
      setControlsEnabled(true);
    }

    if (uploaded > 0) {
      showSuccess(`${uploaded} photo${uploaded === 1 ? '' : 's'} uploaded and attached.`);
      state.loadedAlbumId = null;
      await load({ force: true });
      onChange();
    }
    if (failed > 0) showError(`${failed} file${failed === 1 ? '' : 's'} could not be added.`);
  }

  function openFilePicker() {
    if (!state.albumId || state.busy) return;
    els.fileInput.click();
  }

  function setAlbum(album) {
    const nextId = album?.id || null;
    state.albumTitle = album?.title || '';
    clearMessages();
    closePicker();

    if (state.albumId !== nextId) {
      state.albumId = nextId;
      state.photos = [];
      state.loadedAlbumId = null;
      state.uploadJobs = [];
      renderUploadQueue();
    }

    load();
  }

  function focus() {
    els.root.scrollIntoView({ behavior: 'smooth', block: 'start' });
    els.root.focus?.();
  }

  els.refresh.addEventListener('click', () => load({ force: true }));
  els.add.addEventListener('click', openPicker);
  els.choose.addEventListener('click', openFilePicker);
  els.dropzone.addEventListener('click', (event) => {
    if (event.target !== els.choose) openFilePicker();
  });
  els.dropzone.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openFilePicker();
    }
  });
  els.fileInput.addEventListener('change', () => uploadFiles(els.fileInput.files));

  ['dragenter', 'dragover'].forEach((eventName) => {
    els.dropzone.addEventListener(eventName, (event) => {
      event.preventDefault();
      if (state.albumId && !state.busy) els.dropzone.classList.add('is-dragging');
    });
  });
  ['dragleave', 'drop'].forEach((eventName) => {
    els.dropzone.addEventListener(eventName, (event) => {
      event.preventDefault();
      els.dropzone.classList.remove('is-dragging');
    });
  });
  els.dropzone.addEventListener('drop', (event) => uploadFiles(event.dataTransfer?.files));

  els.pickerRefresh.addEventListener('click', loadPickerImages);
  els.pickerModal.querySelectorAll('[data-photo-picker-close]').forEach((node) => {
    node.addEventListener('click', closePicker);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !els.pickerModal.classList.contains('hidden')) closePicker();
  });

  setAlbum(null);

  return { setAlbum, focus };
}
