// films.js — public Films / Videos section.
// Fetches GET /api/public/videos and renders published films with a modal
// video player. The whole section stays hidden if there are no videos, so the
// homepage looks unchanged until films are published.

import { API_BASE_URL } from './config.js';

export function initFilms() {
  const section = document.getElementById('films');
  const grid = document.getElementById('films-grid');
  if (!section || !grid) return;

  const modal = document.getElementById('film-modal');
  const modalVideo = document.getElementById('film-modal-video');
  const modalTitle = document.getElementById('film-modal-title');
  const modalClose = document.getElementById('film-modal-close');

  if (!modal || !modalVideo || !modalTitle || !modalClose) return;

  function resetModalVideo() {
    modalVideo.pause();
    modalVideo.removeAttribute('src');
    modalVideo.load();
  }

  function openModal(film) {
    if (!film.video?.url) return;
    resetModalVideo();

    modalVideo.preload = 'metadata';
    modalVideo.controls = true;
    modalVideo.playsInline = true;
    modalVideo.src = film.video.url;
    if (film.poster?.url) modalVideo.poster = film.poster.url;
    else modalVideo.removeAttribute('poster');
    modalVideo.load();

    modalTitle.textContent = film.title || '';
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    const playAttempt = modalVideo.play();
    if (playAttempt && playAttempt.catch) playAttempt.catch(() => {});
    modalClose.focus();
  }

  function closeModal() {
    resetModalVideo();
    modal.classList.add('hidden');
    document.body.style.overflow = '';
  }

  function renderCard(film) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'film-card';
    button.setAttribute('aria-label', film.title || 'Video');

    const media = document.createElement('div');
    media.className = 'film-card-media';

    if (film.poster?.url) {
      const img = document.createElement('img');
      img.src = film.poster.url;
      img.alt = film.poster.alt || film.title || '';
      img.loading = 'lazy';
      img.decoding = 'async';
      media.appendChild(img);
    } else {
      const placeholder = document.createElement('span');
      placeholder.className = 'film-card-placeholder';
      placeholder.textContent = 'Video';
      media.appendChild(placeholder);
    }

    const play = document.createElement('span');
    play.className = 'film-card-play';
    play.setAttribute('aria-hidden', 'true');
    play.textContent = '▶';
    media.appendChild(play);

    const title = document.createElement('span');
    title.className = 'film-card-title';
    title.textContent = film.title || '';

    button.append(media, title);
    button.addEventListener('click', () => openModal(film));
    return button;
  }

  function render(films) {
    grid.textContent = '';
    const playable = films.filter((f) => f.video && f.video.url);
    if (!playable.length) {
      section.classList.add('hidden');
      return;
    }
    playable.forEach((film) => grid.appendChild(renderCard(film)));
    section.classList.remove('hidden');
  }

  // Modal wiring
  modalClose.addEventListener('click', closeModal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal || e.target.hasAttribute('data-film-close')) closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.classList.contains('hidden')) closeModal();
  });

  async function load() {
    try {
      const res = await fetch(`${API_BASE_URL}/public/videos`, { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error(`Request failed ${res.status}`);
      const data = await res.json();
      render(data.items || []);
    } catch (err) {
      console.error('[films] load failed:', err);
      section.classList.add('hidden'); // graceful: hide section on failure
    }
  }

  load();
}
