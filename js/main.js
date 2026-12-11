// main.js - entry point. Loads content from the backend API (via contentService),
// renders it, then wires up behavior. Each section loads independently so a
// failure in one (home or albums) does not break the rest of the page.

import { getHomeContent, getAlbums, getThreeDSettings } from './contentService.js';
import { renderHome } from './renderHome.js';
import { initNav } from './nav.js';
import { initHeroVideo } from './heroVideo.js';
import { initReveal } from './reveal.js';
import { initAlbums3D } from './albums3d.js';
import { initFilms } from './films.js';

/** Run a loader and return its value, or null (logged) on failure. */
async function safe(label, fn) {
  try {
    return await fn();
  } catch (err) {
    console.error(`[main] ${label} failed:`, err);
    return null;
  }
}

async function init() {
  // --- Home text/media + 3D scene settings (independent of albums) ---
  const [home, threeDSettings] = await Promise.all([
    safe('home content', getHomeContent),
    safe('3D settings', getThreeDSettings),
  ]);

  if (home) {
    renderHome(home);
  }

  // Behavior wiring is safe to run regardless of data availability.
  initNav();
  initHeroVideo();
  initReveal();
  initFilms();

  // --- Albums carousel: only initialize once albums have been fetched ---
  const albums = (await safe('albums', getAlbums)) ?? [];
  initAlbums3D(albums, threeDSettings ?? {});
}

init();
