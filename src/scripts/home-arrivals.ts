import { softHomeQuery } from './home-text-motion';

const preference = matchMedia('(prefers-reduced-motion: reduce)');
const softHome = matchMedia(softHomeQuery);
const elements = [...document.querySelectorAll<HTMLElement>('[data-arrive]')];
const artwork = elements.filter(element => element.matches('.why-figure, .location-map'));
const textBlocks = [...document.querySelectorAll<HTMLElement>([
  '.series-intro', '.works-header', '.reviews-heading', '.why-title', '.why-item',
  '.order-intro', '.order-step', '.faq-intro', '#merch-location-title', '.location-details',
  '.footer-brand', '.footer-contacts',
].join(','))];
const seenText = new WeakSet<HTMLElement>();
const pageEnd = document.querySelector('[data-page-end]');
let observer: IntersectionObserver;
let pageEndObserver: IntersectionObserver;
let textObserver: IntersectionObserver;

function finish(element: HTMLElement, animate: boolean) {
  element.dataset.arrive = 'done';
  element.toggleAttribute('data-entered', animate);
  observer?.unobserve(element);
}

function observeText() {
  // Start at the viewport edge. Safari's toolbar changing height needs no restart.
  textObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const block = entry.target as HTMLElement;
      seenText.add(block);
      textObserver.unobserve(block);
      if (entry.boundingClientRect.top > innerHeight / 2) block.dataset.softArrival = 'entered';
      else delete block.dataset.softArrival;
    }
  });
  for (const block of textBlocks) {
    if (seenText.has(block)) continue;
    if (block.getBoundingClientRect().top <= innerHeight) {
      seenText.add(block);
      continue;
    }
    block.dataset.softArrival = 'waiting';
    textObserver.observe(block);
  }
}

function observeArrivals() {
  observer?.disconnect();
  pageEndObserver?.disconnect();
  textObserver?.disconnect();
  for (const block of textBlocks) delete block.dataset.softArrival;
  if (softHome.matches || preference.matches || !('IntersectionObserver' in window)) {
    for (const element of elements) {
      element.removeAttribute('data-entered');
      if (element.dataset.arrive === 'waiting') element.dataset.arrive = '';
    }
  }
  if (preference.matches || !('IntersectionObserver' in window)) return;
  if (softHome.matches) observeText();
  const detailed = softHome.matches ? artwork : elements;

  // IntersectionObserver percentage margins are relative to WIDTH, even vertically.
  const inset = Math.round(innerHeight * .22);
  observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      finish(entry.target as HTMLElement, entry.boundingClientRect.top > innerHeight * .12);
    }
  }, { rootMargin: `0px 0px -${inset}px 0px` });

  const restored = scrollY > 0;
  for (const element of detailed) {
    if (element.dataset.arrive === 'done') continue;
    if (restored && element.getClientRects().length && element.getBoundingClientRect().top < innerHeight - inset) {
      finish(element, false);
    } else {
      element.dataset.arrive = 'waiting';
      observer.observe(element);
    }
  }

  // The last lines of the footer can never cross the usual threshold on a tall screen.
  if (pageEnd && !softHome.matches) {
    pageEndObserver = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      for (const element of elements) {
        if (element.dataset.arrive !== 'waiting' || !element.getClientRects().length) continue;
        const bounds = element.getBoundingClientRect();
        if (bounds.bottom > 0 && bounds.top < innerHeight) finish(element, true);
      }
    });
    pageEndObserver.observe(pageEnd);
  }
}

observeArrivals();
window.addEventListener('resize', () => { if (!softHome.matches) observeArrivals(); });
softHome.addEventListener('change', observeArrivals);
preference.addEventListener('change', observeArrivals);
document.addEventListener('focusin', event => {
  if (!(event.target instanceof Element)) return;
  if (softHome.matches) {
    const block = event.target.closest<HTMLElement>('[data-soft-arrival]');
    if (block) {
      seenText.add(block);
      textObserver?.unobserve(block);
      delete block.dataset.softArrival;
    }
    return;
  }
  const element = event.target.closest<HTMLElement>('[data-arrive]');
  if (element) finish(element, false);
});
