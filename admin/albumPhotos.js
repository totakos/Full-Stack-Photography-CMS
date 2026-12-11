// albumPhotos.js — admin album photo management (connect existing IMAGE assets
// to an album via Photo records, edit caption/alt, publish, reorder, remove).
//
// Auth via the HttpOnly admin cookie through adminApiFetch. All server-provided
// text is inserted with textContent/attributes only (XSS-safe).

import { adminApiFetch as apiFetch } from './api.js';

function byId(id) {
  return document.getElementById(id);
}

function assetUrl(asset) {
  // Photo DTO asset has a resolved `url`; raw media list items have secureUrl/url.
  return asset?.url || asset?.secureUrl || '';
}

function assetName(asset) {
  return asset?.originalFilename || asset?.altText || asset?.id || 'Image';
}

function dimensions(asset) {
  return asset?.width && asset?.height ? `${asset.width} x ${asset.height}` : '';
}

export function initAlbumPhotos(options = {}) {
  const onChange = typeof options.onChange === 'function' ? options.onChange : () => {};

  const els = {
    modal: byId('album-photos-modal'),
    title: byId('album-photos-title'),
    refresh: byId('album-photos-refresh'),
    add: byId('album-photos-add'),
    loading: byId('album-photos-loading'),
    error: byId('album-photos-error'),
    success: byId('album-photos-success'),
    empty: byId('album-photos-empty'),
    grid: byId('album-photos-grid'),
    // picker
    pickerModal: byId('album-photo-picker-modal'),
    pickerRefresh: byId('album-photo-picker-refresh'),
    pickerLoading: byId('album-photo-picker-loading'),
    pickerError: byId('album-photo-picker-error'),
    pickerEmpty: byId('album-photo-picker-empty'),
    pickerGrid: byId('album-photo-picker-grid'),
  };

  if (!els.modal) return { open() {} };

  const state = { albumId: null, albumTitle: '', photos: [], busy: false };

  // ---- messages / states ----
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
    els.loading.classList.toggle('hidden', which !== 'loading');
    els.empty.classList.toggle('hidden', which !== 'empty');
    els.grid.classList.toggle('hidden', which !== 'grid');
  }

  function badge(text, kind) {
    const span = document.createElement('span');
    span.className = `album-badge album-badge-${kind}`;
    span.textContent = text;
    return span;
  }

  // ---- render the photo grid ----
  function renderPhotos() {
    els.grid.textContent = '';
    if (!state.photos.length) {
      showState('empty');
      return;
    }

    state.photos.forEach((photo, index) => {
      const li = document.createElement('li');
      li.className = 'album-photo-card';
      li.dataset.id = photo.id;

      // Thumbnail
      const thumb = document.createElement('div');
      thumb.className = 'album-photo-thumb';
      const url = assetUrl(photo.asset);
      if (url) {
        const img = document.createElement('img');
        img.src = url;
        img.alt = photo.altText || photo.asset?.altText || '';
        img.loading = 'lazy';
        thumb.appendChild(img);
      } else {
        const placeholder = document.createElement('span');
        placeholder.textContent = 'Image unavailable';
        thumb.appendChild(placeholder);
      }

      // Order + status row
      const head = document.createElement('div');
      head.className = 'album-photo-head';
      const order = document.createElement('span');
      order.className = 'album-photo-order';
      order.textContent = `#${index + 1}`;
      head.append(order, badge(photo.isPublished ? 'Published' : 'Hidden', photo.isPublished ? 'published' : 'draft'));

      // Editable fields
      const captionField = document.createElement('label');
      captionField.className = 'album-photo-field';
      const captionLabel = document.createElement('span');
      captionLabel.textContent = 'Caption';
      const captionInput = document.createElement('input');
      captionInput.type = 'text';
      captionInput.maxLength = 500;
      captionInput.value = photo.caption || '';
      captionField.append(captionLabel, captionInput);

      const altField = document.createElement('label');
      altField.className = 'album-photo-field';
      const altLabel = document.createElement('span');
      altLabel.textContent = 'Alt text';
      const altInput = document.createElement('input');
      altInput.type = 'text';
      altInput.maxLength = 300;
      altInput.value = photo.altText || '';
      altField.append(altLabel, altInput);

      // Actions
      const actions = document.createElement('div');
      actions.className = 'album-photo-actions';

      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'admin-btn admin-btn-ghost';
      saveBtn.textContent = 'Save';
      saveBtn.addEventListener('click', () =>
        updatePhoto(photo.id, { caption: captionInput.value.trim(), altText: altInput.value.trim() }, 'Photo saved.'),
      );

      const pubBtn = document.createElement('button');
      pubBtn.type = 'button';
      pubBtn.className = 'admin-btn admin-btn-ghost';
      pubBtn.textContent = photo.isPublished ? 'Unpublish' : 'Publish';
      pubBtn.addEventListener('click', () =>
        updatePhoto(photo.id, { isPublished: !photo.isPublished }, photo.isPublished ? 'Photo hidden.' : 'Photo published.'),
      );

      const up = document.createElement('button');
      up.type = 'button';
      up.className = 'admin-btn admin-btn-ghost';
      up.textContent = 'Up';
      up.disabled = index === 0;
      up.addEventListener('click', () => movePhoto(photo.id, -1));

      const down = document.createElement('button');
      down.type = 'button';
      down.className = 'admin-btn admin-btn-ghost';
      down.textContent = 'Down';
      down.disabled = index === state.photos.length - 1;
      down.addEventListener('click', () => movePhoto(photo.id, 1));

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'admin-btn admin-btn-danger';
      remove.textContent = 'Remove';
      remove.addEventListener('click', () => removePhoto(photo.id));

      actions.append(saveBtn, pubBtn, up, down, remove);

      li.append(thumb, head, captionField, altField, actions);
      els.grid.appendChild(li);
    });

    showState('grid');
  }

  // ---- data ops ----
  async function load() {
    if (!state.albumId) return;
    clearMessages();
    showState('loading');
    try {
      const data = await apiFetch(`/admin/albums/${encodeURIComponent(state.albumId)}/photos`);
      state.photos = data.items || [];
      renderPhotos();
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[album-photos] load failed:', err);
        showState('empty');
        showError(err.message || 'Could not load photos.');
      }
    }
  }

  async function updatePhoto(photoId, patch, successMessage) {
    clearMessages();
    try {
      await apiFetch(`/admin/photos/${encodeURIComponent(photoId)}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      showSuccess(successMessage || 'Photo updated.');
      await load();
      onChange();
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[album-photos] update failed:', err);
        showError(err.message || 'Could not update photo.');
      }
    }
  }

  async function removePhoto(photoId) {
    if (!window.confirm('Remove this photo from the album?')) return;
    clearMessages();
    try {
      await apiFetch(`/admin/photos/${encodeURIComponent(photoId)}`, { method: 'DELETE' });
      showSuccess('Photo removed.');
      await load();
      onChange();
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[album-photos] remove failed:', err);
        showError(err.message || 'Could not remove photo.');
      }
    }
  }

  async function movePhoto(photoId, direction) {
    const index = state.photos.findIndex((p) => p.id === photoId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= state.photos.length) return;

    clearMessages();
    const ordered = [...state.photos];
    [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
    const items = ordered.map((p, orderIndex) => ({ id: p.id, orderIndex }));

    try {
      const data = await apiFetch(`/admin/albums/${encodeURIComponent(state.albumId)}/photos/reorder`, {
        method: 'PATCH',
        body: JSON.stringify({ items }),
      });
      state.photos = data.items || [];
      renderPhotos();
      onChange();
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[album-photos] reorder failed:', err);
        showError(err.message || 'Could not reorder photos.');
      }
    }
  }

  // ---- picker (add from library) ----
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

    items.forEach((asset) => {
      const li = document.createElement('li');
      li.className = 'album-picker-item';

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'album-picker-button';

      const img = document.createElement('img');
      img.src = asset.secureUrl || asset.url || '';
      img.alt = asset.altText || assetName(asset);
      img.loading = 'lazy';

      const name = document.createElement('span');
      name.className = 'album-picker-name';
      name.textContent = assetName(asset);

      const meta = document.createElement('span');
      meta.className = 'album-picker-meta';
      meta.textContent = dimensions(asset);

      button.append(img, name, meta);
      button.addEventListener('click', () => addPhoto(asset.id, button, name));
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
        console.error('[album-photos] picker load failed:', err);
        els.pickerError.textContent = err.message || 'Could not load images.';
        showPickerState('error');
      }
    }
  }

  async function addPhoto(assetId, button, nameEl) {
    if (state.busy) return;
    state.busy = true;
    button.disabled = true;
    const original = nameEl.textContent;
    nameEl.textContent = 'Adding...';
    try {
      await apiFetch(`/admin/albums/${encodeURIComponent(state.albumId)}/photos`, {
        method: 'POST',
        body: JSON.stringify({ assetId }),
      });
      nameEl.textContent = 'Added ✓';
      button.classList.add('is-selected');
      await load(); // refresh the grid behind the picker
      onChange();
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[album-photos] add failed:', err);
        nameEl.textContent = original;
        button.disabled = false;
        showError(err.message || 'Could not add photo.');
      }
    } finally {
      state.busy = false;
    }
  }

  function openPicker() {
    els.pickerModal.classList.remove('hidden');
    loadPickerImages();
  }
  function closePicker() {
    els.pickerModal.classList.add('hidden');
  }

  // ---- modal open/close ----
  function open(album) {
    state.albumId = album?.id || null;
    state.albumTitle = album?.title || 'Album';
    state.photos = [];
    if (!state.albumId) return;

    els.title.textContent = `Photos — ${state.albumTitle}`;
    clearMessages();
    els.modal.classList.remove('hidden');
    load();
  }
  function close() {
    els.modal.classList.add('hidden');
    closePicker();
    state.albumId = null;
  }

  // ---- wire events (once) ----
  els.refresh.addEventListener('click', load);
  els.add.addEventListener('click', openPicker);
  els.pickerRefresh.addEventListener('click', loadPickerImages);
  els.modal.querySelectorAll('[data-photos-close]').forEach((node) => node.addEventListener('click', close));
  els.pickerModal.querySelectorAll('[data-photo-picker-close]').forEach((node) =>
    node.addEventListener('click', closePicker),
  );
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (!els.pickerModal.classList.contains('hidden')) closePicker();
    else if (!els.modal.classList.contains('hidden')) close();
  });

  return { open };
}
