// threeDAssets.js - admin 3D Assets manager.
//
// Auth stays server-side through the HttpOnly admin session cookie. All calls
// use adminApiFetch, which sends credentials: "include".

import { adminApiFetch as apiFetch } from './api.js';

function byId(id) {
  return document.getElementById(id);
}

function assetUrl(asset) {
  return asset?.secureUrl || asset?.url || '';
}

function assetName(asset) {
  return asset?.originalFilename || asset?.altText || asset?.id || 'Untitled asset';
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 10 || unit === 0 ? 0 : 1)} ${units[unit]}`;
}

function formatDate(iso) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString();
}

function modelMeta(asset) {
  if (!asset) return '';
  return [asset.format ? asset.format.toUpperCase() : 'MODEL', formatBytes(asset.bytes)].filter(Boolean).join(' / ');
}

function imageMeta(asset) {
  if (!asset) return '';
  const dimensions = asset.width && asset.height ? `${asset.width} x ${asset.height}` : '';
  return [dimensions, formatBytes(asset.bytes)].filter(Boolean).join(' / ');
}

function makeBadge(text, kind) {
  const span = document.createElement('span');
  span.className = `album-badge album-badge-${kind}`;
  span.textContent = text;
  return span;
}

export function initThreeDAssets() {
  const els = {
    root: byId('threed-manager'),
    refresh: byId('threed-refresh'),
    create: byId('threed-create'),
    loading: byId('threed-loading'),
    empty: byId('threed-empty'),
    error: byId('threed-error'),
    success: byId('threed-success'),
    list: byId('threed-list'),
    form: byId('threed-form'),
    mode: byId('threed-form-mode'),
    formTitle: byId('threed-form-title'),
    cancel: byId('threed-cancel'),
    id: byId('threed-id'),
    name: byId('threed-name'),
    description: byId('threed-description'),
    isPublished: byId('threed-is-published'),
    modelAssetId: byId('threed-model-asset-id'),
    modelSummary: byId('threed-model-summary'),
    modelLink: byId('threed-model-link'),
    modelSelect: byId('threed-model-select'),
    modelRemove: byId('threed-model-remove'),
    thumbnailAssetId: byId('threed-thumbnail-asset-id'),
    thumbnailPreview: byId('threed-thumbnail-preview'),
    thumbnailLink: byId('threed-thumbnail-link'),
    thumbnailSelect: byId('threed-thumbnail-select'),
    thumbnailRemove: byId('threed-thumbnail-remove'),
    save: byId('threed-save'),
    activate: byId('threed-activate'),
    delete: byId('threed-delete'),
    pickerModal: byId('threed-picker-modal'),
    pickerKind: byId('threed-picker-kind'),
    pickerTitle: byId('threed-picker-title'),
    pickerRefresh: byId('threed-picker-refresh'),
    pickerLoading: byId('threed-picker-loading'),
    pickerError: byId('threed-picker-error'),
    pickerEmpty: byId('threed-picker-empty'),
    pickerGrid: byId('threed-picker-grid'),
  };

  if (!els.root) return { ensureLoaded() {} };

  const state = {
    loaded: false,
    assets: [],
    pickerItems: [],
    pickerMode: 'model',
    currentId: null,
    currentModel: null,
    currentThumbnail: null,
    saving: false,
  };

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
    formControls.forEach((control) => {
      control.disabled = disabled;
    });
    if (!disabled) {
      const current = state.assets.find((item) => item.id === els.id.value);
      if (current?.isActive) els.activate.disabled = true;
    }
  }

  function showListState(which) {
    els.loading.classList.toggle('hidden', which !== 'loading');
    els.empty.classList.toggle('hidden', which !== 'empty');
    els.list.classList.toggle('hidden', which !== 'list');
  }

  function setModel(asset) {
    state.currentModel = asset || null;
    els.modelAssetId.value = asset?.id || '';

    const url = assetUrl(asset);
    if (url) {
      els.modelSummary.textContent = modelMeta(asset) || 'GLB / GLTF model';
      els.modelLink.href = url;
      els.modelLink.textContent = assetName(asset);
      els.modelLink.removeAttribute('aria-disabled');
    } else {
      els.modelSummary.textContent = 'No model selected';
      els.modelLink.removeAttribute('href');
      els.modelLink.textContent = 'No model selected';
      els.modelLink.setAttribute('aria-disabled', 'true');
    }

    clearMessages();
  }

  function setThumbnail(asset) {
    state.currentThumbnail = asset || null;
    els.thumbnailAssetId.value = asset?.id || '';

    const url = assetUrl(asset);
    if (url) {
      els.thumbnailPreview.src = url;
      els.thumbnailPreview.alt = asset.altText || assetName(asset);
      els.thumbnailPreview.classList.remove('hidden');
      els.thumbnailLink.href = url;
      els.thumbnailLink.textContent = assetName(asset);
      els.thumbnailLink.removeAttribute('aria-disabled');
    } else {
      els.thumbnailPreview.removeAttribute('src');
      els.thumbnailPreview.alt = '';
      els.thumbnailPreview.classList.add('hidden');
      els.thumbnailLink.removeAttribute('href');
      els.thumbnailLink.textContent = 'No thumbnail selected';
      els.thumbnailLink.setAttribute('aria-disabled', 'true');
    }

    clearMessages();
  }

  function renderForm(asset = null) {
    state.currentId = asset?.id || null;
    els.mode.textContent = asset ? 'Edit' : 'Create';
    els.formTitle.textContent = asset ? asset.name : 'New 3D Asset';
    els.id.value = asset?.id || '';
    els.name.value = asset?.name || '';
    els.description.value = asset?.description || '';
    els.isPublished.checked = Boolean(asset?.isPublished);
    els.delete.classList.toggle('hidden', !asset);
    els.activate.classList.toggle('hidden', !asset);
    els.activate.disabled = Boolean(asset?.isActive);
    els.activate.textContent = asset?.isActive ? 'Active' : 'Activate';
    setModel(asset?.model || null);
    setThumbnail(asset?.thumbnail || null);
  }

  function renderList() {
    els.list.textContent = '';
    if (!state.assets.length) {
      showListState('empty');
      return;
    }

    state.assets.forEach((asset) => {
      const li = document.createElement('li');
      li.className = 'threed-row';
      if (asset.id === state.currentId) li.classList.add('is-selected');
      if (asset.isActive) li.classList.add('is-active');

      const thumb = document.createElement('button');
      thumb.type = 'button';
      thumb.className = 'threed-row-thumb';
      const thumbUrl = assetUrl(asset.thumbnail);
      if (thumbUrl) {
        const img = document.createElement('img');
        img.src = thumbUrl;
        img.alt = asset.thumbnail?.altText || asset.name;
        img.loading = 'lazy';
        thumb.appendChild(img);
      } else {
        const span = document.createElement('span');
        span.textContent = '3D';
        thumb.appendChild(span);
      }
      thumb.addEventListener('click', () => editAsset(asset.id));

      const main = document.createElement('div');
      main.className = 'threed-row-main';

      const title = document.createElement('button');
      title.type = 'button';
      title.className = 'threed-row-title';
      title.textContent = asset.name;
      title.addEventListener('click', () => editAsset(asset.id));

      const meta = document.createElement('span');
      meta.className = 'threed-row-meta';
      meta.textContent = `${assetName(asset.model)} / ${modelMeta(asset.model) || 'model'} / updated ${formatDate(asset.updatedAt)}`;

      const flags = document.createElement('div');
      flags.className = 'threed-row-flags';
      flags.append(
        makeBadge(asset.isActive ? 'Active' : 'Inactive', asset.isActive ? 'published' : 'draft'),
        makeBadge(asset.isPublished ? 'Published' : 'Draft', asset.isPublished ? 'published' : 'draft'),
      );

      main.append(title, meta, flags);

      const actions = document.createElement('div');
      actions.className = 'threed-row-actions';

      const activate = document.createElement('button');
      activate.type = 'button';
      activate.className = 'admin-btn admin-btn-ghost';
      activate.textContent = asset.isActive ? 'Active' : 'Activate';
      activate.disabled = Boolean(asset.isActive);
      activate.addEventListener('click', () => activateAsset(asset.id));

      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'admin-btn admin-btn-ghost';
      edit.textContent = 'Edit';
      edit.addEventListener('click', () => editAsset(asset.id));

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'admin-btn admin-btn-ghost';
      remove.textContent = 'Delete';
      remove.addEventListener('click', () => deleteAsset(asset.id));

      actions.append(activate, edit, remove);
      li.append(thumb, main, actions);
      els.list.appendChild(li);
    });

    showListState('list');
  }

  function syncCurrentForm() {
    if (!state.currentId) return;
    const asset = state.assets.find((item) => item.id === state.currentId);
    if (asset) renderForm(asset);
  }

  async function load() {
    clearMessages();
    showListState('loading');

    try {
      const data = await apiFetch('/admin/three-d-assets');
      state.assets = data.items || [];
      state.loaded = true;
      renderList();
      if (!state.currentId) renderForm();
      else syncCurrentForm();
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[3d assets] load failed:', err);
        showListState('empty');
        showError(err.message || 'Could not load 3D assets.');
      }
    }
  }

  function editAsset(id) {
    const asset = state.assets.find((item) => item.id === id);
    if (!asset) return;
    renderForm(asset);
    renderList();
  }

  function payload() {
    return {
      name: els.name.value.trim(),
      description: els.description.value.trim(),
      modelAssetId: els.modelAssetId.value,
      thumbnailAssetId: els.thumbnailAssetId.value || null,
      isPublished: els.isPublished.checked,
    };
  }

  async function save(event) {
    event.preventDefault();
    if (state.saving) return;
    if (!els.form.reportValidity()) return;
    if (!els.modelAssetId.value) {
      showError('Select a GLB/GLTF model before saving.');
      return;
    }

    state.saving = true;
    clearMessages();
    setFormDisabled(true);
    els.save.textContent = 'Saving...';

    try {
      const id = els.id.value;
      const data = await apiFetch(id ? `/admin/three-d-assets/${encodeURIComponent(id)}` : '/admin/three-d-assets', {
        method: id ? 'PUT' : 'POST',
        body: JSON.stringify(payload()),
      });
      await load();
      editAsset(data.asset.id);
      showSuccess('3D asset saved.');
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[3d assets] save failed:', err);
        showError(err.message || 'Could not save 3D asset.');
      }
    } finally {
      state.saving = false;
      els.save.textContent = 'Save 3D asset';
      setFormDisabled(false);
    }
  }

  async function activateAsset(id = els.id.value) {
    if (!id) return;
    clearMessages();

    try {
      const data = await apiFetch(`/admin/three-d-assets/${encodeURIComponent(id)}/activate`, { method: 'PATCH' });
      await load();
      editAsset(data.asset.id);
      showSuccess('3D asset activated.');
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[3d assets] activate failed:', err);
        showError(err.message || 'Could not activate 3D asset.');
      }
    }
  }

  async function deleteAsset(id = els.id.value) {
    if (!id) return;
    const asset = state.assets.find((item) => item.id === id);
    if (!window.confirm(`Delete "${asset?.name || 'this 3D asset'}"?`)) return;

    clearMessages();
    try {
      await apiFetch(`/admin/three-d-assets/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (state.currentId === id) {
        state.currentId = null;
        renderForm();
      }
      await load();
      showSuccess('3D asset deleted.');
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[3d assets] delete failed:', err);
        showError(err.message || 'Could not delete 3D asset.');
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

    const selectedId = state.pickerMode === 'model' ? els.modelAssetId.value : els.thumbnailAssetId.value;
    items.forEach((asset) => {
      const li = document.createElement('li');
      li.className = 'album-picker-item';
      if (asset.id === selectedId) li.classList.add('is-selected');

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'album-picker-button';

      if (state.pickerMode === 'thumbnail') {
        const img = document.createElement('img');
        img.src = assetUrl(asset);
        img.alt = asset.altText || assetName(asset);
        img.loading = 'lazy';
        button.appendChild(img);
      } else {
        const file = document.createElement('div');
        file.className = 'threed-picker-file';
        file.textContent = (asset.format || '3D').toUpperCase();
        button.appendChild(file);
      }

      const name = document.createElement('span');
      name.className = 'album-picker-name';
      name.textContent = assetName(asset);

      const meta = document.createElement('span');
      meta.className = 'album-picker-meta';
      meta.textContent = state.pickerMode === 'thumbnail' ? imageMeta(asset) : modelMeta(asset);

      button.append(name, meta);
      button.addEventListener('click', () => {
        if (state.pickerMode === 'thumbnail') setThumbnail(asset);
        else setModel(asset);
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
    const type = state.pickerMode === 'thumbnail' ? 'IMAGE' : 'MODEL_3D';

    try {
      const data = await apiFetch(`/admin/media?type=${encodeURIComponent(type)}&page=1&pageSize=100`);
      state.pickerItems = data.items || [];
      renderPicker(state.pickerItems);
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[3d assets] picker failed:', err);
        els.pickerError.textContent = err.message || 'Could not load media assets.';
        showPickerState('error');
      }
    }
  }

  function openPicker(mode) {
    state.pickerMode = mode;
    if (mode === 'thumbnail') {
      els.pickerKind.textContent = 'Images';
      els.pickerTitle.textContent = 'Select thumbnail image';
      els.pickerEmpty.textContent = 'No uploaded images yet.';
    } else {
      els.pickerKind.textContent = '3D Models';
      els.pickerTitle.textContent = 'Select GLB/GLTF model';
      els.pickerEmpty.textContent = 'No uploaded GLB/GLTF model assets yet.';
    }
    els.pickerModal.classList.remove('hidden');
    loadPickerAssets();
  }

  function closePicker() {
    els.pickerModal.classList.add('hidden');
  }

  els.refresh.addEventListener('click', load);
  els.create.addEventListener('click', () => {
    state.currentId = null;
    renderForm();
    renderList();
    els.name.focus();
  });
  els.cancel.addEventListener('click', () => {
    state.currentId = null;
    renderForm();
    renderList();
  });
  els.form.addEventListener('submit', save);
  els.activate.addEventListener('click', () => activateAsset());
  els.delete.addEventListener('click', () => deleteAsset());
  els.modelSelect.addEventListener('click', () => openPicker('model'));
  els.modelRemove.addEventListener('click', () => setModel(null));
  els.thumbnailSelect.addEventListener('click', () => openPicker('thumbnail'));
  els.thumbnailRemove.addEventListener('click', () => setThumbnail(null));
  els.pickerRefresh.addEventListener('click', loadPickerAssets);
  els.pickerModal.querySelectorAll('[data-threed-picker-close]').forEach((node) => {
    node.addEventListener('click', closePicker);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !els.pickerModal.classList.contains('hidden')) closePicker();
  });
  els.form.addEventListener('input', clearMessages);

  function ensureLoaded() {
    if (!state.loaded) load();
  }

  return { ensureLoaded };
}
