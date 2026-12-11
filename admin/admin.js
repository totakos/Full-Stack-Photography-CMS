// admin.js — admin dashboard shell controller.
//
// Auth is enforced by the backend HttpOnly cookie session. This script never
// reads/writes tokens (no localStorage). It only asks the backend "am I an
// admin?" via GET /api/admin/me (sent WITH credentials so the cookie rides
// along), and shows the shell only if the answer is yes.

import { API_BASE_URL } from '../js/config.js';
import { adminApiFetch } from './api.js';
import { initAlbums } from './albums.js';
import { initHomeContent } from './homeContent.js';
import { initMediaLibrary } from './media.js';
import { initMessages } from './messages.js';
import { initThreeDAssets } from './threeDAssets.js';

let albums = null;
let homeContent = null;
let mediaLibrary = null;
let messages = null;
let threeDAssets = null;

const el = {
  loading: document.getElementById('admin-loading'),
  gate: document.getElementById('admin-gate'),
  app: document.getElementById('admin-app'),
  email: document.getElementById('admin-user-email'),
  greeting: document.getElementById('admin-greeting-name'),
  pageTitle: document.getElementById('admin-page-title'),
  logout: document.getElementById('admin-logout'),
  navItems: Array.from(document.querySelectorAll('.admin-nav-item')),
  panels: Array.from(document.querySelectorAll('.admin-panel')),
};

/** Ask the backend who we are. Returns the admin object, or null if not authed. */
async function fetchAdmin() {
  try {
    const res = await fetch(`${API_BASE_URL}/admin/me`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null; // 401 / 403 / anything non-2xx => not authenticated
    const data = await res.json();
    return data.admin ?? null;
  } catch (err) {
    console.error('[admin] auth check failed:', err);
    return null;
  }
}

function showGate() {
  el.loading.classList.add('hidden');
  el.app.classList.add('hidden');
  el.gate.classList.remove('hidden');
}

function showApp(admin) {
  el.email.textContent = admin.email ?? '';
  if (el.greeting) el.greeting.textContent = admin.name ? `, ${admin.name}` : '';

  el.loading.classList.add('hidden');
  el.gate.classList.add('hidden');
  el.app.classList.remove('hidden');

  albums = initAlbums();
  homeContent = initHomeContent();
  mediaLibrary = initMediaLibrary();
  messages = initMessages();
  threeDAssets = initThreeDAssets();
  setupNav();
  setupLogout();
}

/** Sidebar -> panel switching (client-side only, no routing). */
function setupNav() {
  el.navItems.forEach((btn) => {
    btn.addEventListener('click', () => {
      const section = btn.dataset.section;

      el.navItems.forEach((b) => b.classList.toggle('is-active', b === btn));
      el.panels.forEach((p) => p.classList.toggle('is-active', p.dataset.panel === section));
      el.pageTitle.textContent = btn.textContent.trim();

      // Lazy-load section data on first open.
      if (section === 'albums' && albums) albums.ensureLoaded();
      if (section === 'home' && homeContent) homeContent.ensureLoaded();
      if (section === 'media' && mediaLibrary) mediaLibrary.ensureLoaded();
      if (section === 'messages' && messages) messages.ensureLoaded();
      if (section === 'threed' && threeDAssets) threeDAssets.ensureLoaded();
    });
  });
}

function setupLogout() {
  el.logout.addEventListener('click', async () => {
    el.logout.disabled = true;
    try {
      await adminApiFetch('/auth/logout', { method: 'POST' });
    } catch (err) {
      console.error('[admin] logout request failed:', err);
    } finally {
      // Cookie is cleared server-side; leave the admin area regardless.
      window.location.href = '../index.html';
    }
  });
}

async function init() {
  const admin = await fetchAdmin();
  if (!admin) {
    showGate();
    return;
  }
  showApp(admin);
}

init();
