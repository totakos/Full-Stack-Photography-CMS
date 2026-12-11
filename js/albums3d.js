// albums3d.js
// Three.js ring carousel. Arrows, keyboard and drag/swipe rotate the album covers.
//
// Relies on the global `THREE` provided by the three.min.js script tag.

import { buildAlbumBackgroundMedia, createBackgroundController } from './albumBackground.js';
import { API_BASE_URL } from './config.js';

function createRoundedCardGeometry(width, height) {
  const x = width / 2;
  const y = height / 2;
  const radius = Math.min(width, height) * 0.08;
  const outline = new THREE.Shape();
  outline.moveTo(-x + radius, -y);
  outline.lineTo(x - radius, -y);
  outline.quadraticCurveTo(x, -y, x, -y + radius);
  outline.lineTo(x, y - radius);
  outline.quadraticCurveTo(x, y, x - radius, y);
  outline.lineTo(-x + radius, y);
  outline.quadraticCurveTo(-x, y, -x, y - radius);
  outline.lineTo(-x, -y + radius);
  outline.quadraticCurveTo(-x, -y, -x + radius, -y);

  const geometry = new THREE.ShapeGeometry(outline);
  const uv = geometry.getAttribute('uv');
  // ShapeGeometry uses local coordinates as UVs. Map the original card bounds to the full cover.
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) / width + 0.5, uv.getY(i) / height + 0.5);
  }
  return geometry;
}

export function initAlbums3D(albums, settings = {}) {
  let currentIndex = 0;
  let isAnimating = false;
  const albumsSection = document.getElementById('albums');
  const albumBackgroundCache = new Map();
  let backgroundController = null;
  let backgroundRequestToken = 0;

  function albumCoverBackgroundItem(album, index) {
    if (!album?.cover) return null;
    return {
      id: album.slug || `album-${index}`,
      type: 'IMAGE',
      url: album.cover,
      posterUrl: album.cover,
      alt: album.name || '',
      sortOrder: index,
    };
  }

  function replaceBackgroundController(media) {
    if (backgroundController) backgroundController.cleanup();
    backgroundController = null;

    const safeMedia = media.filter((item) => item && (item.url || item.posterUrl));
    if (!safeMedia.length) return;

    backgroundController = createBackgroundController(albumsSection, safeMedia, {
      layerClassName: 'albums-bg-layer',
    });
    backgroundController.start();
  }

  async function loadAlbumBackgroundMedia(album) {
    if (!album?.slug) return [];
    if (!albumBackgroundCache.has(album.slug)) {
      albumBackgroundCache.set(
        album.slug,
        fetch(`${API_BASE_URL}/public/albums/${encodeURIComponent(album.slug)}`, {
          cache: 'no-store',
          headers: { Accept: 'application/json' },
        })
          .then((res) => {
            if (!res.ok) throw new Error(`Album background request failed ${res.status}`);
            return res.json();
          })
          .then((detail) => buildAlbumBackgroundMedia(detail))
          .catch((err) => {
            console.warn('[albums3d] album background media failed:', err);
            albumBackgroundCache.delete(album.slug);
            return [];
          }),
      );
    }
    return albumBackgroundCache.get(album.slug);
  }

  function showAlbumBackground(index) {
    const album = albums[index];
    const token = ++backgroundRequestToken;
    const fallback = albumCoverBackgroundItem(album, index);
    replaceBackgroundController(fallback ? [fallback] : []);

    loadAlbumBackgroundMedia(album).then((media) => {
      if (token !== backgroundRequestToken) return;
      replaceBackgroundController(media.length ? media : fallback ? [fallback] : []);
    });
  }

  // Scene settings (from threeDSettings.json) with safe fallbacks.
  const sceneCfg = settings.scene || {};
  const cardCfg = sceneCfg.card || {};
  const camPos = sceneCfg.cameraPosition || { x: 0, y: 0.6, z: 7 };

  // ---------- THREE.JS SCENE ----------
  const canvas = document.getElementById('three-canvas');
  const scene = new THREE.Scene();
  const tCamera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  tCamera.position.set(camPos.x, camPos.y, camPos.z);
  tCamera.lookAt(0, 0.2, 0);

  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputEncoding = THREE.sRGBEncoding;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    renderer.setSize(rect.width, rect.height, false);
    const aspect = rect.width / Math.max(rect.height, 1);
    tCamera.aspect = aspect;
    tCamera.fov = aspect < 1.3 ? 60 : 45;
    tCamera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);

  // ---------- ALBUM RING ----------
  const N = albums.length;
  const STEP = (Math.PI * 2) / Math.max(N, 1);

  const CARD_W = cardCfg.width ?? 2.6, CARD_H = cardCfg.height ?? 3.5, CARD_GAP = cardCfg.gap ?? 0.7;
  // Ακτίνα ώστε η απόσταση γειτονικών καρτών (χορδή) ≥ πλάτος + κενό:
  // chord = 2R·sin(STEP/2)  =>  R = (CARD_W + CARD_GAP) / (2·sin(STEP/2))
  const minRadius = N > 1 ? (CARD_W + CARD_GAP) / (2 * Math.sin(STEP / 2)) : 0;
  // Frontend-only πλάτυσμα: ανοίγουμε λίγο το δαχτυλίδι ώστε οι πλαϊνές
  // συλλογές να πιάνουν περισσότερο πλάτος (χωρίς να βγαίνουν εκτός οθόνης).
  const RING_SPREAD = 1.2;
  const RING_RADIUS = Math.max(sceneCfg.ringRadiusMin ?? 3.1, minRadius) * RING_SPREAD;

  // Keep the front cover at a fixed depth as the ring radius changes.
  const FRONT_Z = sceneCfg.frontZ ?? 1.5;
  const RING_CENTER = new THREE.Vector3(0, 0.55, FRONT_Z - RING_RADIUS);

  // Τράβα τον θεατή λίγο πίσω σε μεγάλα δαχτυλίδια για να χωράνε τα πλαϊνά
  tCamera.position.z = Math.max(7, RING_RADIUS * 0.56 + 5.1);
  tCamera.lookAt(0, 0.2, 0);

  const texLoader = new THREE.TextureLoader();
  texLoader.setCrossOrigin('anonymous');

  const cardGeometry = createRoundedCardGeometry(CARD_W, CARD_H);
  const billboards = [];
  for (let i = 0; i < albums.length; i++) {
    const tex = texLoader.load(albums[i].cover);
    tex.encoding = THREE.sRGBEncoding;
    tex.minFilter = THREE.LinearFilter;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide });
    const billboard = new THREE.Mesh(cardGeometry, mat);
    billboard.userData = { albumIndex: i, baseAngle: i * STEP };
    scene.add(billboard);
    billboards.push(billboard);
  }

  // Γωνία δαχτυλιδιού: 0 = album 0 μπροστά. Tween προς target.
  let ringAngle = 0;
  let ringTarget = 0;

  function layoutRing() {
    billboards.forEach(b => {
      let a = b.userData.baseAngle + ringAngle; // 0 = μπροστά
      // FIX: κανονικοποίηση στο [-π, π] ώστε η περιστροφή να μη συσσωρεύεται
      a = Math.atan2(Math.sin(a), Math.cos(a));

      const x = Math.sin(a) * RING_RADIUS;
      const z = Math.cos(a) * RING_RADIUS;
      const cos = Math.cos(a); // 1 μπροστά, -1 πίσω

      b.position.set(
        RING_CENTER.x + x,
        RING_CENTER.y + (1 - cos) * 0.55,   // τα πίσω λίγο ψηλότερα (όπως στο reference)
        RING_CENTER.z + z
      );
      // Κλίση καθώς γυρνάνε στο πλάι — λιγότερη κλίση = πιο φαρδιές πλαϊνές κάρτες
      b.rotation.y = a * 0.30;
      // Φωτεινότητα: μπροστά καθαρό, πίσω σκοτεινότερο
      const c = 0.4 + 0.6 * Math.max(0, (cos + 1) / 2);
      b.material.color.setRGB(c, c, c);
      // Μπροστά πάνω από τα πίσω
      b.renderOrder = Math.round(cos * 10);
    });
  }
  layoutRing();

  // ---------- ANIMATION STATE ----------
  let hoveredIndex = -1;

  function animate() {
    requestAnimationFrame(animate);

    // Ring rotation: smooth ease toward target
    const diff = ringTarget - ringAngle;
    if (Math.abs(diff) > 0.0001) {
      ringAngle += diff * 0.07;
      if (Math.abs(ringTarget - ringAngle) < 0.0005) ringAngle = ringTarget;
    } else if (isAnimating) {
      isAnimating = false;
      // Υγιεινή: τύλιξε τις τιμές όταν ηρεμήσει το δαχτυλίδι
      const wrapped = Math.atan2(Math.sin(ringAngle), Math.cos(ringAngle));
      ringAngle = wrapped;
      ringTarget = wrapped;
    }
    // Πολύ ελαφριά αιώρηση του δαχτυλιδιού
    layoutRing();

    // Hover στη μπροστινή κάρτα → μικρό scale up (ομαλά)
    billboards.forEach((b) => {
      const index = b.userData.albumIndex;
      const isHovered = hoveredIndex === index;
      const target = isHovered ? (index === currentIndex ? 1.06 : 1.03) : 1.0;
      const s = b.scale.x + (target - b.scale.x) * 0.15;
      b.scale.set(s, s, s);
    });

    renderer.render(scene, tCamera);
  }
  animate();

  // ---------- NAVIGATION ----------
  const nameEl = document.getElementById('album-name-text');
  const numberEl = document.getElementById('album-number-text');
  const countEl = document.getElementById('album-count-text');

  // Initial label for the front album (data-driven, no hard-coded HTML).
  if (albums.length) {
    nameEl.textContent = albums[currentIndex].name;
    numberEl.textContent = albums[currentIndex].label;
    countEl.textContent = albums[currentIndex].count;
    showAlbumBackground(currentIndex);
  }

  function updateInfoText() {
    nameEl.classList.add('swapping');
    countEl.classList.add('swapping');
    setTimeout(() => {
      nameEl.textContent = albums[currentIndex].name;
      numberEl.textContent = albums[currentIndex].label;
      countEl.textContent = albums[currentIndex].count;
      nameEl.classList.remove('swapping');
      countEl.classList.remove('swapping');
    }, 220);
  }

  function shortestDeltaTo(targetIndex) {
    const forward = (targetIndex - currentIndex + albums.length) % albums.length;
    const backward = forward - albums.length;
    return forward <= Math.abs(backward) ? forward : backward;
  }

  function setActiveIndex(targetIndex, forcedDelta = null) {
    if (albums.length < 2) return;
    const normalizedTarget = (targetIndex + albums.length) % albums.length;
    const delta = forcedDelta ?? shortestDeltaTo(normalizedTarget);
    if (delta === 0) return;

    isAnimating = true;
    currentIndex = normalizedTarget;
    ringTarget -= delta * STEP;

    showAlbumBackground(currentIndex);
    updateInfoText();
  }

  function navigate(direction) {
    setActiveIndex(currentIndex + direction, direction);
  }

  // Με 1 μόνο album, κρύψε τα βέλη
  if (albums.length < 2) {
    document.getElementById('prev-btn').style.display = 'none';
    document.getElementById('next-btn').style.display = 'none';
  }

  document.getElementById('next-btn').addEventListener('click', () => navigate(+1));
  document.getElementById('prev-btn').addEventListener('click', () => navigate(-1));

  document.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') navigate(+1);
    if (e.key === 'ArrowLeft') navigate(-1);
  });

  // ---------- Click a card / title to open the album detail page ----------
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  function openAlbum(index) {
    const album = albums[index];
    if (album && album.slug) {
      window.location.href = `album.html?slug=${encodeURIComponent(album.slug)}`;
    }
  }

  function albumIndexAtPoint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return -1;
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, tCamera);
    const hits = raycaster.intersectObjects(billboards, false);
    return hits.length ? hits[0].object.userData.albumIndex : -1;
  }

  // The album title under the carousel is an explicit, accessible open target.
  if (albums.length) {
    nameEl.style.cursor = 'pointer';
    nameEl.setAttribute('role', 'link');
    nameEl.setAttribute('tabindex', '0');
    nameEl.addEventListener('click', () => openAlbum(currentIndex));
    nameEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openAlbum(currentIndex);
      }
    });

    // Pointer/scale up μόνο όταν ο κέρσορας είναι πάνω στη ΜΠΡΟΣΤΙΝΗ κάρτα.
    canvas.addEventListener('mousemove', (e) => {
      const hoverIndex = albumIndexAtPoint(e.clientX, e.clientY);
      hoveredIndex = hoverIndex;
      canvas.style.cursor = hoverIndex >= 0 ? 'pointer' : 'default';
    });
    canvas.addEventListener('mouseleave', () => {
      hoveredIndex = -1;
      canvas.style.cursor = 'default';
    });
  }

  // Drag / swipe (a near-stationary release is treated as a click -> open)
  let dragStartX = 0;
  let dragging = false;
  canvas.addEventListener('mousedown', (e) => { dragStartX = e.clientX; dragging = true; });
  window.addEventListener('mouseup', (e) => {
    if (!dragging) return;
    dragging = false;
    const dx = e.clientX - dragStartX;
    if (Math.abs(dx) > 40) { navigate(dx > 0 ? -1 : +1); return; }
    if (Math.abs(dx) < 6) {
      const index = albumIndexAtPoint(e.clientX, e.clientY);
      if (index >= 0 && index !== currentIndex) {
        setActiveIndex(index);
        return;
      }
      if (index === currentIndex) openAlbum(index); // μόνο η μπροστινή κάρτα
    }
  });
  canvas.addEventListener('touchstart', (e) => { dragStartX = e.touches[0].clientX; dragging = true; }, { passive: true });
  canvas.addEventListener('touchend', (e) => {
    if (!dragging) return;
    dragging = false;
    const touch = e.changedTouches[0];
    const dx = touch.clientX - dragStartX;
    if (Math.abs(dx) > 40) { navigate(dx > 0 ? -1 : +1); return; }
    if (Math.abs(dx) < 6) {
      const index = albumIndexAtPoint(touch.clientX, touch.clientY);
      if (index >= 0 && index !== currentIndex) {
        setActiveIndex(index);
        return;
      }
      if (index === currentIndex) openAlbum(index); // μόνο η μπροστινή κάρτα
    }
  });
}
