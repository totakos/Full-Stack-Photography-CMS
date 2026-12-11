// renderHome.js
// Renders all public text/media from homeContent.json into the existing
// markup. Elements stay empty in index.html and are filled here, so the
// visual result is identical to the hard-coded version.

// Render a brand like "Aris <em>Lefkadios</em>" without using innerHTML.
function setBrand(el, brand) {
  if (!el) return;
  el.textContent = '';
  el.appendChild(document.createTextNode(brand.name + ' '));
  const em = document.createElement('em');
  em.textContent = brand.accent;
  el.appendChild(em);
}

// Render a title containing a "{highlight}" marker, wrapping the word in <em>.
function setHighlighted(el, template, word) {
  if (!el) return;
  el.textContent = '';
  const [before, after = ''] = template.split('{highlight}');
  el.appendChild(document.createTextNode(before));
  const em = document.createElement('em');
  em.textContent = word;
  el.appendChild(em);
  el.appendChild(document.createTextNode(after));
}

function clearVideoSource(video) {
  video.pause();
  video.removeAttribute('src');
  video.load();
  video.classList.remove('is-playing');
}

function shouldLoadHeroVideo() {
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const smallScreen = window.matchMedia?.('(max-width: 640px)').matches;
  const saveData = navigator.connection?.saveData;
  return !reducedMotion && !smallScreen && !saveData;
}

function setHeroPoster(section, posterUrl) {
  if (!section) return;
  if (!posterUrl) {
    section.style.removeProperty('--hero-poster');
    return;
  }
  section.style.setProperty('--hero-poster', `url("${posterUrl.replace(/"/g, '\\"')}")`);
}

function setHeroVideo(video, hero) {
  if (!video) return;

  const poster = hero.poster || '';
  const videoUrl = hero.videoUrl || '';

  video.muted = true;
  video.autoplay = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.setAttribute('playsinline', '');

  if (poster) video.poster = poster;
  else video.removeAttribute('poster');

  if (!videoUrl || !shouldLoadHeroVideo()) {
    clearVideoSource(video);
    return;
  }

  if (video.getAttribute('src') !== videoUrl) {
    video.src = videoUrl;
    video.load();
  }

  const playAttempt = video.play();
  if (playAttempt && playAttempt.then) {
    playAttempt
      .then(() => video.classList.add('is-playing'))
      .catch(() => video.classList.remove('is-playing'));
  }
}

export function renderHome(content) {
  // ---------- NAV ----------
  setBrand(document.getElementById('logo'), content.logo);

  const navList = document.getElementById('nav-links');
  if (navList) {
    navList.textContent = '';
    content.nav.forEach(item => {
      const li = document.createElement('li');
      const a = document.createElement('a');
      // Η επικοινωνία ζει πλέον σε ξεχωριστή σελίδα· το backend nav δίνει
      // ακόμη '#contact' (αμετάβλητο), οπότε το ανακατευθύνουμε frontend-only.
      a.href = item.href === '#contact' ? 'contact.html' : item.href;
      a.textContent = item.label;
      li.appendChild(a);
      navList.appendChild(li);
    });
  }

  // ---------- HERO ----------
  const hero = content.hero;
  const overline = document.getElementById('hero-overline');
  if (overline) overline.textContent = hero.overline;
  setHighlighted(document.getElementById('hero-title'), hero.title, hero.highlight);
  const sub = document.getElementById('hero-sub');
  if (sub) sub.textContent = hero.subtitle;

  setHeroPoster(document.getElementById('hero'), hero.poster || '');
  setHeroVideo(document.getElementById('hero-video'), hero);

  // ---------- BIO ----------
  const bio = content.bio;
  setBrand(document.getElementById('bio-title'), bio.title);
  const quote = document.getElementById('bio-quote');
  if (quote) quote.textContent = bio.quote;
  const text = document.getElementById('bio-text');
  if (text) text.textContent = bio.text;
  const portrait = document.getElementById('bio-portrait');
  if (portrait) portrait.style.backgroundImage = `url('${bio.portrait}')`;

  // ---------- FOOTER ----------
  const footer = content.footer;
  const email = document.getElementById('footer-email');
  if (email) {
    email.textContent = footer.email;
    email.href = `mailto:${footer.email}`;
  }
  const socials = document.getElementById('footer-socials');
  if (socials) {
    socials.textContent = '';
    footer.socials.forEach(social => {
      const a = document.createElement('a');
      a.href = social.href;
      a.textContent = social.label;
      socials.appendChild(a);
    });
  }
}
