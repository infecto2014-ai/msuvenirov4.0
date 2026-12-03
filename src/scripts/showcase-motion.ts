import { softHomeQuery } from './home-text-motion';

export function animateShowcase(rail: HTMLElement) {
  if (!('IntersectionObserver' in window)) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  if (reduced.matches) return;
  const section = rail.closest('section')!;
  const hint = section.querySelector<HTMLElement>('[data-swipe-hint]')!;
  const intro = section.querySelector<HTMLElement>('.series-intro')!;
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      if (entry.target === rail) rail.dataset.assembly = 'play';
      if (entry.target === intro) intro.dataset.showcaseIntro = 'play';
    }
  }, { threshold: .12 });

  // Restored scroll positions and content already visible on load stay still.
  if (rail.getBoundingClientRect().top >= innerHeight * .55) {
    rail.dataset.assembly = 'ready';
    observer.observe(rail);
  }
  if (!matchMedia(softHomeQuery).matches && intro.getBoundingClientRect().top > innerHeight) {
    intro.dataset.showcaseIntro = 'ready';
    observer.observe(intro);
  }

  // The cookie panel can cover the bottom of the rail on a first visit.
  const banner = document.querySelector<HTMLElement>('#cookie-settings');
  let hintObserver: IntersectionObserver | undefined;
  const bannerSize = new ResizeObserver(watchHint);
  function watchHint() {
    hintObserver?.disconnect();
    const cover = banner?.getBoundingClientRect();
    const inset = cover?.height && cover.left <= innerWidth / 2 && cover.right >= innerWidth / 2
      ? Math.max(0, innerHeight - cover.top) : 0;
    hintObserver = new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio < .99) return;
      hintObserver?.disconnect();
      bannerSize.disconnect();
      hint.dataset.playing = '';
    }, { threshold: .99, rootMargin: `0px 0px -${Math.ceil(inset)}px 0px` });
    hintObserver.observe(hint);
  }
  if (matchMedia('(pointer: coarse)').matches) {
    if (banner) bannerSize.observe(banner);
    watchHint();
  }

  function dismiss() {
    observer.disconnect();
    bannerSize.disconnect();
    hintObserver?.disconnect();
    delete hint.dataset.playing;
    delete rail.dataset.assembly;
    delete intro.dataset.showcaseIntro;
  }
  rail.addEventListener('pointerdown', dismiss, { once: true });
  rail.addEventListener('keydown', dismiss, { once: true });
  rail.addEventListener('wheel', event => { if (event.deltaX || event.shiftKey) dismiss(); }, { passive: true });
  hint.addEventListener('animationend', event => {
    if (event.target === hint) delete hint.dataset.playing;
  });
  reduced.addEventListener('change', dismiss, { once: true });
}
