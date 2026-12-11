// albums.js - admin Albums Manager.
//
// Auth is handled by the HttpOnly admin session cookie through adminApiFetch.
// All server-provided text is inserted with textContent/attributes only.

import { adminApiFetch as apiFetch } from './api.js';
import { initAlbumEditorPhotos } from './albumEditorPhotos.js';

function byId(id) {
  return document.getElementById(id);
}

function assetUrl(asset) {
  return asset?.secureUrl || asset?.url || '';
}

function assetName(asset) {
  return asset?.originalFilename || asset?.altText || asset?.id || 'Untitled image';
}

function formatDate(iso) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString();
}

function slugify(value) {
  const slug = String(value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');

  return slug || 'album';
}

function dimensions(asset) {
  return asset?.width && asset?.height ? `${asset.width} x ${asset.height}` : '';
}

export function initAlbums() {
  const els = {
    root: byId('albums-manager'),
    refresh: byId('albums-refresh'),
    create: byId('album-create'),
    loading: byId('albums-loading'),
    empty: byId('albums-empty'),
    error: byId('albums-error'),
    success: byId('albums-success'),
    list: byId('albums-list'),
    form: byId('album-form'),
    mode: byId('album-form-mode'),
    formTitle: byId('album-form-title'),
    cancel: byId('album-cancel'),
    id: byId('album-id'),
    title: byId('album-title'),
    label: byId('album-label'),
    slug: byId('album-slug'),
    description: byId('album-description'),
    orderIndex: byId('album-order-index'),
    isPublished: byId('album-is-published'),
    coverAssetId: byId('album-cover-asset-id'),
    coverPreview: byId('album-cover-preview'),
    coverLink: byId('album-cover-link'),
    coverSelect: byId('album-cover-select'),
    coverRemove: byId('album-cover-remove'),
    save: byId('album-save'),
    delete: byId('album-delete'),
    pickerModal: byId('album-cover-picker-modal'),
    pickerRefresh: byId('album-cover-picker-refresh'),
    pickerLoading: byId('album-cover-picker-loading'),
    pickerError: byId('album-cover-picker-error'),
    pickerEmpty: byId('album-cover-picker-empty'),
    pickerGrid: byId('album-cover-picker-grid'),
  };

  if (!els.root) return { ensureLoaded() {} };

  const state = {
    loaded: false,
    albums: [],
    images: [],
    currentId: null,
    currentCover: null,
    slugTouched: false,
    saving: false,
  };

  const formControls = Array.from(els.form.elements);

  // Inline album photo manager. Refresh the album list on change so per-album
  // counts stay accurate.
  const albumEditorPhotos = initAlbumEditorPhotos({ onChange: load });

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
    formControls.forEach((control) => {
      control.disabled = disabled;
    });
  }

  function showListState(which) {
    els.loading.classList.toggle('hidden', which !== 'loading');
    els.empty.classList.toggle('hidden', which !== 'empty');
    els.list.classList.toggle('hidden', which !== 'list');
  }

  function setCover(asset) {
    state.currentCover = asset || null;
    els.coverAssetId.value = asset?.id || '';

    const url = assetUrl(asset);
    if (url) {
      els.coverPreview.src = url;
      els.coverPreview.alt = asset.altText || assetName(asset);
      els.coverPreview.classList.remove('hidden');
      els.coverLink.href = url;
      els.coverLink.textContent = assetName(asset);
      els.coverLink.removeAttribute('aria-disabled');
    } else {
      els.coverPreview.removeAttribute('src');
      els.coverPreview.alt = '';
      els.coverPreview.classList.add('hidden');
      els.coverLink.removeAttribute('href');
      els.coverLink.textContent = 'No cover selected';
      els.coverLink.setAttribute('aria-disabled', 'true');
    }

    clearMessages();
  }

  function renderForm(album = null) {
    state.currentId = album?.id || null;
    state.slugTouched = Boolean(album);
    els.mode.textContent = album ? 'Edit' : 'Create';
    els.formTitle.textContent = album ? album.title : 'New Album';
    els.id.value = album?.id || '';
    els.title.value = album?.title || '';
    els.label.value = album?.label || '';
    els.slug.value = album?.slug || '';
    els.description.value = album?.description || '';
    els.orderIndex.value = String(album?.orderIndex ?? state.albums.length);
    els.isPublished.checked = Boolean(album?.isPublished);
    els.delete.classList.toggle('hidden', !album);
    setCover(album?.coverAsset || null);
    albumEditorPhotos.setAlbum(album ? { id: album.id, title: album.title } : null);
  }

  function badge(text, kind) {
    const span = document.createElement('span');
    span.className = `album-badge album-badge-${kind}`;
    span.textContent = text;
    return span;
  }

  function renderList() {
    els.list.textContent = '';
    if (!state.albums.length) {
      showListState('empty');
      return;
    }

    state.albums.forEach((album, index) => {
      const li = document.createElement('li');
      li.className = 'album-row';
      if (album.id === state.currentId) li.classList.add('is-active');

      const thumb = document.createElement('button');
      thumb.type = 'button';
      thumb.className = 'album-row-thumb';
      const coverUrl = assetUrl(album.coverAsset);
      if (coverUrl) {
        const img = document.createElement('img');
        img.src = coverUrl;
        img.alt = album.coverAsset?.altText || album.title;
        img.loading = 'lazy';
        thumb.appendChild(img);
      } else {
        const placeholder = document.createElement('span');
        placeholder.textContent = 'No cover';
        thumb.appendChild(placeholder);
      }
      thumb.addEventListener('click', () => editAlbum(album.id));

      const main = document.createElement('div');
      main.className = 'album-row-main';

      const title = document.createElement('button');
      title.type = 'button';
      title.className = 'album-row-title';
      title.textContent = album.title;
      title.addEventListener('click', () => editAlbum(album.id));

      const meta = document.createElement('span');
      meta.className = 'album-row-meta';
      meta.textContent = `${album.label} / ${album.slug} / order ${album.orderIndex}`;

      const flags = document.createElement('div');
      flags.className = 'album-row-flags';
      flags.append(badge(album.isPublished ? 'Published' : 'Draft', album.isPublished ? 'published' : 'draft'));

      main.append(title, meta, flags);

      const actions = document.createElement('div');
      actions.className = 'album-row-actions';

      const up = document.createElement('button');
      up.type = 'button';
      up.className = 'admin-btn admin-btn-ghost';
      up.textContent = 'Up';
      up.disabled = index === 0;
      up.addEventListener('click', () => moveAlbum(album.id, -1));

      const down = document.createElement('button');
      down.type = 'button';
      down.className = 'admin-btn admin-btn-ghost';
      down.textContent = 'Down';
      down.disabled = index === state.albums.length - 1;
      down.addEventListener('click', () => moveAlbum(album.id, 1));

      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'admin-btn admin-btn-ghost';
      edit.textContent = 'Edit';
      edit.addEventListener('click', () => editAlbum(album.id));

      const managePhotos = document.createElement('button');
      managePhotos.type = 'button';
      managePhotos.className = 'admin-btn admin-btn-ghost';
      managePhotos.textContent = `Photos (${album.photoCount ?? 0})`;
      managePhotos.addEventListener('click', () => {
        editAlbum(album.id);
        albumEditorPhotos.focus();
      });

      actions.append(up, down, edit, managePhotos);
      li.append(thumb, main, actions);
      els.list.appendChild(li);
    });

    showListState('list');
  }

  function syncCurrentForm() {
    if (!state.currentId) return;
    const album = state.albums.find((item) => item.id === state.currentId);
    if (album) renderForm(album);
  }

  async function load() {
    clearMessages();
    showListState('loading');

    try {
      const data = await apiFetch('/admin/albums');
      state.albums = data.items || [];
      state.loaded = true;
      renderList();
      if (!state.currentId) renderForm();
      else syncCurrentForm();
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[albums] load failed:', err);
        showListState('empty');
        showError(err.message || 'Could not load albums.');
      }
    }
  }

  function editAlbum(id) {
    const album = state.albums.find((item) => item.id === id);
    if (!album) return;
    renderForm(album);
    renderList();
  }

  function payload() {
    const orderIndex = Number.parseInt(els.orderIndex.value || String(state.albums.length), 10);
    return {
      title: els.title.value.trim(),
      label: els.label.value.trim(),
      slug: els.slug.value.trim(),
      description: els.description.value.trim(),
      coverAssetId: els.coverAssetId.value || null,
      orderIndex: Number.isFinite(orderIndex) ? orderIndex : state.albums.length,
      isPublished: els.isPublished.checked,
    };
  }

  async function save(event) {
    event.preventDefault();
    if (state.saving) return;
    if (!els.form.reportValidity()) return;

    state.saving = true;
    clearMessages();
    setFormDisabled(true);
    els.save.textContent = 'Saving...';

    try {
      const id = els.id.value;
      const data = await apiFetch(id ? `/admin/albums/${encodeURIComponent(id)}` : '/admin/albums', {
        method: id ? 'PUT' : 'POST',
        body: JSON.stringify(payload()),
      });
      showSuccess('Album saved.');
      await load();
      editAlbum(data.album.id);
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[albums] save failed:', err);
        showError(err.message || 'Could not save album.');
      }
    } finally {
      state.saving = false;
      els.save.textContent = 'Save album';
      setFormDisabled(false);
    }
  }

  async function deleteCurrent() {
    const id = els.id.value;
    if (!id) return;
    const album = state.albums.find((item) => item.id === id);
    if (!window.confirm(`Delete "${album?.title || 'this album'}"?`)) return;

    clearMessages();
    try {
      await apiFetch(`/admin/albums/${encodeURIComponent(id)}`, { method: 'DELETE' });
      showSuccess('Album deleted.');
      state.currentId = null;
      renderForm();
      await load();
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[albums] delete failed:', err);
        showError(err.message || 'Could not delete album.');
      }
    }
  }

  async function moveAlbum(id, direction) {
    const index = state.albums.findIndex((album) => album.id === id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= state.albums.length) return;

    clearMessages();
    const ordered = [...state.albums];
    [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
    const items = ordered.map((album, orderIndex) => ({ id: album.id, orderIndex }));

    try {
      const data = await apiFetch('/admin/albums/reorder', {
        method: 'PATCH',
        body: JSON.stringify({ items }),
      });
      state.albums = data.items || [];
      renderList();
      syncCurrentForm();
      showSuccess('Album order saved.');
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[albums] reorder failed:', err);
        showError(err.message || 'Could not reorder albums.');
      }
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

    items.forEach((asset) => {
      const li = document.createElement('li');
      li.className = 'album-picker-item';
      if (asset.id === els.coverAssetId.value) li.classList.add('is-selected');

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'album-picker-button';

      const img = document.createElement('img');
      img.src = assetUrl(asset);
      img.alt = asset.altText || assetName(asset);
      img.loading = 'lazy';

      const name = document.createElement('span');
      name.className = 'album-picker-name';
      name.textContent = assetName(asset);

      const meta = document.createElement('span');
      meta.className = 'album-picker-meta';
      meta.textContent = dimensions(asset);

      button.append(img, name, meta);
      button.addEventListener('click', () => {
        setCover(asset);
        closePicker();
      });
      li.appendChild(button);
      els.pickerGrid.appendChild(li);
    });

    showPickerState('grid');
  }

  async function loadImages() {
    showPickerState('loading');
    els.pickerError.textContent = '';

    try {
      const data = await apiFetch('/admin/media?type=IMAGE&page=1&pageSize=100');
      state.images = data.items || [];
      renderPicker(state.images);
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[albums] image picker failed:', err);
        els.pickerError.textContent = err.message || 'Could not load images.';
        showPickerState('error');
      }
    }
  }

  function openPicker() {
    els.pickerModal.classList.remove('hidden');
    loadImages();
  }

  function closePicker() {
    els.pickerModal.classList.add('hidden');
  }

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
  els.coverSelect.addEventListener('click', openPicker);
  els.coverRemove.addEventListener('click', () => setCover(null));
  els.pickerRefresh.addEventListener('click', loadImages);
  els.pickerModal.querySelectorAll('[data-album-picker-close]').forEach((node) => {
    node.addEventListener('click', closePicker);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !els.pickerModal.classList.contains('hidden')) closePicker();
  });
  els.title.addEventListener('input', () => {
    if (!state.slugTouched) els.slug.value = slugify(els.title.value);
  });
  els.slug.addEventListener('input', () => {
    state.slugTouched = true;
  });
  els.form.addEventListener('input', clearMessages);

  function ensureLoaded() {
    if (!state.loaded) load();
  }

  return { ensureLoaded };
}
