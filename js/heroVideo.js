// heroVideo.js
// Hero background video + parallax fade of the hero content on scroll.
// The video only becomes visible once it actually starts playing, so the
// poster/background image stays as a fallback if autoplay is blocked.

export function initHeroVideo() {
  const heroContent = document.querySelector('.hero-content');
  const scrollHint = document.querySelector('.scroll-hint');

  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    // Fade + drift hero content as the next section approaches
    const vh = window.innerHeight || 800;
    if (heroContent) {
      heroContent.style.opacity = Math.max(0, 1 - y / (vh * 0.55));
      heroContent.style.transform = `translateY(${y * 0.25}px)`;
    }
    if (scrollHint) {
      scrollHint.style.opacity = Math.max(0, 1 - y / (vh * 0.22));
    }
  });

  // Hero video: show only once it actually plays (poster stays as fallback)
  const heroVideo = document.querySelector('.hero video');
  if (heroVideo) {
    const showVideo = () => heroVideo.classList.add('is-playing');
    const showPoster = () => heroVideo.classList.remove('is-playing');

    heroVideo.addEventListener('playing', showVideo);
    heroVideo.addEventListener('pause', showPoster);
    heroVideo.addEventListener('emptied', showPoster);
    heroVideo.addEventListener('error', showPoster);
    heroVideo.addEventListener('stalled', showPoster);

    if (heroVideo.getAttribute('src')) {
      const tryPlay = heroVideo.play();
      if (tryPlay && tryPlay.catch) tryPlay.catch(showPoster);
    }
  }
}
