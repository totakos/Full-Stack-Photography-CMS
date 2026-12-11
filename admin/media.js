// media.js - admin Collection panel.
//
// Uploads and media actions use the HttpOnly admin session cookie through
// credentialed requests. No auth tokens or Cloudinary secrets live here.

import { adminApiFetch as apiFetch, adminApiUpload } from './api.js';

const PAGE_SIZE = 60;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
const MAX_MODEL_BYTES = 30 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const VIDEO_TYPES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);

const KINDS = {
  IMAGE: {
    accept: 'image/jpeg,image/png,image/webp',
    hint: 'JPG, PNG or WebP up to 10MB each. Upload starts automatically.',
    title: 'Drop images here',
    noun: 'Image',
  },
  VIDEO: {
    accept: 'video/mp4,video/webm,video/quicktime',
    hint: 'MP4, WebM or MOV up to 100MB each. Upload starts automatically.',
    title: 'Drop videos here',
    noun: 'Video',
  },
  MODEL_3D: {
    accept: '.glb,.gltf,model/gltf-binary,model/gltf+json',
    hint: 'GLB or GLTF up to 30MB each. Upload starts automatically.',
    title: 'Drop 3D models here',
    noun: 'Model',
  },
};

function byId(id) {
  return document.getElementById(id);
}

function assetUrl(asset) {
  return asset?.secureUrl || asset?.url || '';
}

function filename(asset) {
  return asset?.originalFilename || asset?.cloudinaryPublicId || asset?.id || 'Untitled asset';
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

function formatDate(iso) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString();
}

function dimensions(asset) {
  return asset?.width && asset?.height ? `${asset.width} x ${asset.height}` : 'No dimensions';
}

function validateFile(file, kind) {
  if (!file) {
    const noun = kind === 'VIDEO' ? 'video' : kind === 'MODEL_3D' ? '3D model' : 'image';
    return `Choose a ${noun} first.`;
  }
  if (kind === 'VIDEO') {
    if (!VIDEO_TYPES.has(file.type)) return 'Use an MP4, WebM or MOV video.';
    if (file.size > MAX_VIDEO_BYTES) return 'Video must be 100MB or smaller.';
    return '';
  }
  if (kind === 'MODEL_3D') {
    const name = (file.name || '').toLowerCase();
    if (!name.endsWith('.glb') && !name.endsWith('.gltf')) return 'Use a .glb or .gltf model.';
    if (file.size > MAX_MODEL_BYTES) return 'Model must be 30MB or smaller.';
    return '';
  }
  if (!IMAGE_TYPES.has(file.type)) return 'Use a JPG, PNG or WebP image.';
  if (file.size > MAX_IMAGE_BYTES) return 'Image must be 10MB or smaller.';
  return '';
}

function makeUploadJob(file, kind, index) {
  const error = validateFile(file, kind);
  return {
    id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2)}`,
    file,
    kind,
    progress: 0,
    status: error ? 'error' : 'queued',
    message: error || 'Queued',
  };
}

export function initMediaLibrary() {
  const els = {
    root: byId('media-library'),
    form: byId('media-upload-form'),
    dropzone: byId('media-dropzone'),
    fileInput: byId('media-file-input'),
    choose: byId('media-choose-file'),
    selectedFile: byId('media-selected-file'),
    dropzoneTitle: byId('media-dropzone-title'),
    kinds: byId('media-kinds'),
    altText: byId('media-alt-text'),
    uploadType: byId('media-upload-type'),
    uploadQueue: byId('media-upload-queue'),
    refresh: byId('media-refresh'),
    filters: byId('media-filters'),
    count: byId('media-count'),
    loading: byId('media-loading'),
    error: byId('media-error'),
    success: byId('media-success'),
    empty: byId('media-empty'),
    grid: byId('media-grid'),
    pager: byId('media-pager'),
    prev: byId('media-prev'),
    next: byId('media-next'),
    pageInfo: byId('media-pageinfo'),
  };

  if (!els.root) return { ensureLoaded() {} };

  const state = {
    loaded: false,
    page: 1,
    totalPages: 1,
    type: '',
    uploading: false,
    uploadKind: 'IMAGE',
    uploadJobs: [],
  };

  function kindConfig() {
    return KINDS[state.uploadKind] || KINDS.IMAGE;
  }

  function clearMessages() {
    els.error.textContent = '';
    els.error.classList.add('hidden');
    els.success.textContent = '';
    els.success.classList.add('hidden');
  }

  function showError(message) {
    els.error.textContent = message;
    els.error.classList.remove('hidden');
  }

  function showSuccess(message) {
    els.success.textContent = message;
    els.success.classList.remove('hidden');
  }

  function updateUploadHint() {
    const config = kindConfig();
    els.uploadType.value = state.uploadKind;
    els.fileInput.setAttribute('accept', config.accept);
    if (els.dropzoneTitle) els.dropzoneTitle.textContent = config.title;
    els.selectedFile.textContent = config.hint;
  }

  function renderUploadQueue() {
    els.uploadQueue.textContent = '';
    els.uploadQueue.classList.toggle('hidden', state.uploadJobs.length === 0);
    els.dropzone.classList.toggle('has-file', state.uploadJobs.length > 0);

    state.uploadJobs.forEach((job) => {
      const item = document.createElement('li');
      item.className = `media-upload-item is-${job.status}`;

      const main = document.createElement('div');
      main.className = 'media-upload-item-main';

      const name = document.createElement('span');
      name.className = 'media-upload-item-name';
      name.textContent = job.file.name || 'Untitled file';

      const meta = document.createElement('span');
      meta.className = 'media-upload-item-meta';
      meta.textContent = `${kindConfigFor(job.kind).noun} - ${formatBytes(job.file.size)}`;

      main.append(name, meta);

      const status = document.createElement('span');
      status.className = 'media-upload-item-status';
      status.textContent = job.message;

      const progress = document.createElement('div');
      progress.className = 'media-upload-item-progress';
      const bar = document.createElement('span');
      bar.style.width = `${Math.max(0, Math.min(100, job.progress))}%`;
      progress.appendChild(bar);

      item.append(main, status, progress);
      els.uploadQueue.appendChild(item);
    });
  }

  function kindConfigFor(kind) {
    return KINDS[kind] || KINDS.IMAGE;
  }

  function updateJob(job, updates) {
    Object.assign(job, updates);
    renderUploadQueue();
  }

  function resetUploadQueue() {
    state.uploadJobs = [];
    renderUploadQueue();
  }

  function setUploading(uploading) {
    state.uploading = uploading;
    els.choose.disabled = uploading;
    els.fileInput.disabled = uploading;
    els.altText.disabled = uploading;
    if (els.kinds) {
      els.kinds.querySelectorAll('.media-kind').forEach((btn) => { btn.disabled = uploading; });
    }
    els.dropzone.classList.toggle('is-disabled', uploading);
  }

  function setUploadKind(kind) {
    if (state.uploading) return;
    state.uploadKind = KINDS[kind] ? kind : 'IMAGE';
    els.fileInput.value = '';
    clearMessages();
    updateUploadHint();
    resetUploadQueue();
    if (els.kinds) {
      els.kinds.querySelectorAll('.media-kind').forEach((btn) =>
        btn.classList.toggle('is-active', btn.dataset.kind === state.uploadKind),
      );
    }
  }

  function showListState(which) {
    els.loading.classList.toggle('hidden', which !== 'loading');
    els.empty.classList.toggle('hidden', which !== 'empty');
    els.grid.classList.toggle('hidden', which !== 'grid');
    els.pager.classList.toggle('hidden', which !== 'grid' || state.totalPages <= 1);
  }

  function renderPager(data) {
    state.totalPages = data.totalPages;
    els.pageInfo.textContent = `Page ${data.page} of ${data.totalPages}`;
    els.prev.disabled = data.page <= 1;
    els.next.disabled = data.page >= data.totalPages;
    els.count.textContent = `${data.total} asset${data.total === 1 ? '' : 's'}`;
  }

  function makeMeta(label, value) {
    const item = document.createElement('span');
    item.className = 'media-card-meta-item';

    const labelEl = document.createElement('span');
    labelEl.className = 'media-card-meta-label';
    labelEl.textContent = label;

    const valueEl = document.createElement('span');
    valueEl.textContent = value || '-';

    item.append(labelEl, valueEl);
    return item;
  }

  function renderCard(asset) {
    const card = document.createElement('li');
    card.className = 'media-card';

    const thumbLink = document.createElement('a');
    thumbLink.className = 'media-thumb';
    const url = assetUrl(asset);
    if (url) {
      thumbLink.href = url;
      thumbLink.target = '_blank';
      thumbLink.rel = 'noopener';
    }

    if (asset.type === 'IMAGE' && url) {
      const img = document.createElement('img');
      img.src = url;
      img.alt = asset.altText || filename(asset);
      img.loading = 'lazy';
      thumbLink.appendChild(img);
    } else {
      const placeholder = document.createElement('span');
      placeholder.textContent = asset.type || 'MEDIA';
      thumbLink.appendChild(placeholder);
    }

    const body = document.createElement('div');
    body.className = 'media-card-body';

    const title = document.createElement('span');
    title.className = 'media-card-title';
    title.textContent = filename(asset);

    const meta = document.createElement('div');
    meta.className = 'media-card-meta';
    meta.append(
      makeMeta('Type', asset.type),
      makeMeta('Size', formatBytes(asset.bytes)),
      makeMeta('Dimensions', dimensions(asset)),
      makeMeta('Created', formatDate(asset.createdAt)),
    );

    const actions = document.createElement('div');
    actions.className = 'media-card-actions';

    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'admin-btn admin-btn-danger media-delete';
    deleteBtn.type = 'button';
    deleteBtn.textContent = 'Delete';
    deleteBtn.addEventListener('click', () => deleteAsset(asset));

    actions.appendChild(deleteBtn);
    body.append(title, meta, actions);
    card.append(thumbLink, body);
    return card;
  }

  function renderGrid(items) {
    els.grid.textContent = '';
    if (!items.length) {
      showListState('empty');
      return;
    }

    items.forEach((asset) => {
      els.grid.appendChild(renderCard(asset));
    });
    showListState('grid');
  }

  async function load() {
    showListState('loading');
    els.count.textContent = '';

    try {
      const params = new URLSearchParams({ page: String(state.page), pageSize: String(PAGE_SIZE) });
      if (state.type) params.set('type', state.type);
      const data = await apiFetch(`/admin/media?${params.toString()}`);
      state.loaded = true;
      renderPager(data);
      renderGrid(data.items || []);
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[media] load failed:', err);
        showListState('empty');
        showError(err.message || 'Could not load media.');
      }
    }
  }

  function resetFilterToAll() {
    state.type = '';
    state.page = 1;
    els.filters.querySelectorAll('.media-filter').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.type === '');
    });
  }

  async function uploadFiles(fileList) {
    if (state.uploading) return;

    clearMessages();
    const files = Array.from(fileList || []).filter(Boolean);
    if (!files.length) {
      showError('Choose one or more files first.');
      return;
    }

    state.uploadJobs = files.map((file, index) => makeUploadJob(file, state.uploadKind, index));
    renderUploadQueue();

    const validJobs = state.uploadJobs.filter((job) => job.status !== 'error');
    let uploaded = 0;
    let failed = state.uploadJobs.length - validJobs.length;

    if (!validJobs.length) {
      showError('No valid files to upload.');
      els.fileInput.value = '';
      return;
    }

    setUploading(true);
    const altText = els.altText.value.trim();

    try {
      for (const job of validJobs) {
        updateJob(job, { status: 'uploading', message: 'Uploading...', progress: 0 });

        const formData = new FormData();
        formData.append('file', job.file);
        formData.append('type', job.kind);
        formData.append('altText', altText);

        try {
          await adminApiUpload('/admin/media/upload', formData, (percent) => {
            updateJob(job, {
              progress: percent,
              message: percent >= 100 ? 'Processing...' : 'Uploading...',
            });
          });
          uploaded += 1;
          updateJob(job, { status: 'success', message: 'Uploaded', progress: 100 });
        } catch (err) {
          if (err.message === 'unauthorized') return;
          failed += 1;
          console.error('[media] upload failed:', err);
          updateJob(job, {
            status: 'error',
            message: err.message || 'Upload failed.',
            progress: 0,
          });
        }
      }
    } finally {
      setUploading(false);
      els.fileInput.value = '';
      updateUploadHint();
    }

    if (uploaded > 0) {
      showSuccess(`${uploaded} file${uploaded === 1 ? '' : 's'} uploaded successfully.`);
      resetFilterToAll();
      await load();
    }

    if (failed > 0) {
      showError(`${failed} file${failed === 1 ? '' : 's'} could not be uploaded.`);
    }
  }

  async function deleteAsset(asset) {
    const name = filename(asset);
    if (!window.confirm(`Delete "${name}" from the collection?`)) return;

    clearMessages();
    try {
      await apiFetch(`/admin/media/${encodeURIComponent(asset.id)}`, { method: 'DELETE' });
      showSuccess('Asset deleted.');
      if (els.grid.children.length === 1 && state.page > 1) state.page -= 1;
      await load();
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[media] delete failed:', err);
        showError(err.message || 'Could not delete asset.');
      }
    }
  }

  function openFilePicker() {
    if (!state.uploading) els.fileInput.click();
  }

  updateUploadHint();
  renderUploadQueue();

  els.form.addEventListener('submit', (event) => event.preventDefault());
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
  els.fileInput.addEventListener('change', () => {
    uploadFiles(els.fileInput.files);
  });

  ['dragenter', 'dragover'].forEach((eventName) => {
    els.dropzone.addEventListener(eventName, (event) => {
      event.preventDefault();
      if (!state.uploading) els.dropzone.classList.add('is-dragging');
    });
  });
  ['dragleave', 'drop'].forEach((eventName) => {
    els.dropzone.addEventListener(eventName, (event) => {
      event.preventDefault();
      els.dropzone.classList.remove('is-dragging');
    });
  });
  els.dropzone.addEventListener('drop', (event) => {
    if (state.uploading) return;
    uploadFiles(event.dataTransfer?.files);
  });

  if (els.kinds) {
    els.kinds.querySelectorAll('.media-kind').forEach((btn) => {
      btn.addEventListener('click', () => setUploadKind(btn.dataset.kind));
    });
  }

  els.refresh.addEventListener('click', () => load());
  els.filters.querySelectorAll('.media-filter').forEach((btn) => {
    btn.addEventListener('click', () => {
      els.filters.querySelectorAll('.media-filter').forEach((item) => item.classList.toggle('is-active', item === btn));
      state.type = btn.dataset.type || '';
      state.page = 1;
      clearMessages();
      load();
    });
  });
  els.prev.addEventListener('click', () => {
    if (state.page > 1) {
      state.page -= 1;
      load();
    }
  });
  els.next.addEventListener('click', () => {
    if (state.page < state.totalPages) {
      state.page += 1;
      load();
    }
  });

  function ensureLoaded() {
    if (!state.loaded) load();
  }

  return { ensureLoaded };
}
