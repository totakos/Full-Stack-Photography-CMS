// messages.js — admin Contact Messages inbox.
//
// All authenticated requests use credentials:'include' (HttpOnly cookie); no
// tokens are read/stored. All sender-supplied content is inserted via
// textContent / DOM nodes — never innerHTML — so stored messages cannot
// execute as HTML (stored-XSS safe).

import { adminApiFetch as apiFetch } from './api.js';

const PAGE_SIZE = 20;
const PREVIEW_LEN = 90;

function formatDate(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString();
}

function preview(text) {
  const flat = String(text).replace(/\s+/g, ' ').trim();
  return flat.length > PREVIEW_LEN ? `${flat.slice(0, PREVIEW_LEN)}…` : flat;
}

export function initMessages() {
  const els = {
    filters: document.getElementById('msg-filters'),
    refresh: document.getElementById('msg-refresh'),
    loading: document.getElementById('msg-loading'),
    error: document.getElementById('msg-error'),
    empty: document.getElementById('msg-empty'),
    list: document.getElementById('msg-list'),
    pager: document.getElementById('msg-pager'),
    prev: document.getElementById('msg-prev'),
    next: document.getElementById('msg-next'),
    pageInfo: document.getElementById('msg-pageinfo'),
    // modal
    modal: document.getElementById('msg-modal'),
    detailName: document.getElementById('msg-detail-name'),
    detailEmail: document.getElementById('msg-detail-email'),
    detailStatus: document.getElementById('msg-detail-status'),
    detailDate: document.getElementById('msg-detail-date'),
    detailBody: document.getElementById('msg-detail-body'),
    actionRead: document.getElementById('msg-action-read'),
    actionArchive: document.getElementById('msg-action-archive'),
    actionDelete: document.getElementById('msg-action-delete'),
  };

  const state = { page: 1, totalPages: 1, status: '', loaded: false, currentId: null };

  // ---- state visibility helpers ----
  function showOnly(which) {
    els.loading.classList.toggle('hidden', which !== 'loading');
    els.error.classList.toggle('hidden', which !== 'error');
    els.empty.classList.toggle('hidden', which !== 'empty');
    els.list.classList.toggle('hidden', which !== 'list');
    els.pager.classList.toggle('hidden', which !== 'list');
  }

  function badge(status) {
    const span = document.createElement('span');
    span.className = `msg-badge msg-badge-${status.toLowerCase()}`;
    span.textContent = status;
    return span;
  }

  // ---- list ----
  function renderList(items) {
    els.list.textContent = '';
    if (!items.length) {
      showOnly('empty');
      return;
    }

    items.forEach((m) => {
      const li = document.createElement('li');
      li.className = 'msg-row';
      if (m.status === 'NEW') li.classList.add('is-unread');
      li.dataset.id = m.id;

      const main = document.createElement('div');
      main.className = 'msg-row-main';

      const name = document.createElement('span');
      name.className = 'msg-row-name';
      name.textContent = m.name; // textContent => XSS-safe

      const prev = document.createElement('span');
      prev.className = 'msg-row-preview';
      prev.textContent = preview(m.message);

      main.append(name, prev);

      const meta = document.createElement('div');
      meta.className = 'msg-row-meta';
      const date = document.createElement('span');
      date.className = 'msg-row-date';
      date.textContent = formatDate(m.createdAt);
      meta.append(badge(m.status), date);

      li.append(main, meta);
      li.addEventListener('click', () => openDetail(m.id));
      els.list.appendChild(li);
    });

    showOnly('list');
  }

  function renderPager(data) {
    state.totalPages = data.totalPages;
    els.pageInfo.textContent = `Page ${data.page} of ${data.totalPages} · ${data.total} total`;
    els.prev.disabled = data.page <= 1;
    els.next.disabled = data.page >= data.totalPages;
  }

  async function load() {
    showOnly('loading');
    try {
      const params = new URLSearchParams({ page: String(state.page), pageSize: String(PAGE_SIZE) });
      if (state.status) params.set('status', state.status);
      const data = await apiFetch(`/admin/contact-messages?${params.toString()}`);
      state.loaded = true;
      renderList(data.items);
      renderPager(data);
    } catch (err) {
      if (err.message !== 'unauthorized') {
        console.error('[messages] load failed:', err);
        showOnly('error');
      }
    }
  }

  // ---- detail modal ----
  function openModal() {
    els.modal.classList.remove('hidden');
  }
  function closeModal() {
    els.modal.classList.add('hidden');
    state.currentId = null;
  }

  async function openDetail(id) {
    try {
      const { message } = await apiFetch(`/admin/contact-messages/${id}`);
      state.currentId = message.id;

      els.detailName.textContent = message.name;
      els.detailEmail.textContent = message.email;
      els.detailEmail.href = `mailto:${encodeURIComponent(message.email)}`;
      els.detailDate.textContent = formatDate(message.createdAt);
      els.detailStatus.textContent = message.status;
      els.detailStatus.className = `msg-badge msg-badge-${message.status.toLowerCase()}`;
      els.detailBody.textContent = message.message; // textContent => XSS-safe

      openModal();

      // Auto-advance NEW -> READ on open (so the inbox reflects "seen").
      if (message.status === 'NEW') {
        await changeStatus('READ', { silent: true });
      }
    } catch (err) {
      if (err.message !== 'unauthorized') console.error('[messages] detail failed:', err);
    }
  }

  async function changeStatus(status, opts = {}) {
    if (!state.currentId) return;
    try {
      const { message } = await apiFetch(`/admin/contact-messages/${state.currentId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      els.detailStatus.textContent = message.status;
      els.detailStatus.className = `msg-badge msg-badge-${message.status.toLowerCase()}`;
      await load(); // keep the list in sync
    } catch (err) {
      if (err.message !== 'unauthorized' && !opts.silent) {
        console.error('[messages] status change failed:', err);
      }
    }
  }

  async function deleteCurrent() {
    if (!state.currentId) return;
    if (!window.confirm('Delete this message? It will be hidden from the inbox.')) return;
    try {
      await apiFetch(`/admin/contact-messages/${state.currentId}`, { method: 'DELETE' });
      closeModal();
      await load();
    } catch (err) {
      if (err.message !== 'unauthorized') console.error('[messages] delete failed:', err);
    }
  }

  // ---- wire events (once) ----
  els.refresh.addEventListener('click', () => load());

  els.filters.querySelectorAll('.msg-filter').forEach((btn) => {
    btn.addEventListener('click', () => {
      els.filters.querySelectorAll('.msg-filter').forEach((b) => b.classList.toggle('is-active', b === btn));
      state.status = btn.dataset.filter || '';
      state.page = 1;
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

  els.modal.querySelectorAll('[data-close]').forEach((node) => node.addEventListener('click', closeModal));
  els.actionRead.addEventListener('click', () => changeStatus('READ'));
  els.actionArchive.addEventListener('click', () => changeStatus('ARCHIVED'));
  els.actionDelete.addEventListener('click', () => deleteCurrent());

  // Lazy-load: only fetch when the panel is first opened.
  function ensureLoaded() {
    if (!state.loaded) load();
  }

  return { ensureLoaded };
}
