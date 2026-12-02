// Ordinary entrances play once. Scroll-linked pictures use their own timelines.
const preference = matchMedia('(prefers-reduced-motion: reduce)');
const elements = [...document.querySelectorAll<HTMLElement>('[data-arrive]')];
const pageEnd = document.querySelector('[data-page-end]');
let observer: IntersectionObserver;
let pageEndObserver: IntersectionObserver;

function finish(element: HTMLElement, animate: boolean) {
  element.dataset.arrive = 'done';
  element.toggleAttribute('data-entered', animate);
  observer?.unobserve(element);
}

function observeArrivals() {
  observer?.disconnect();
  pageEndObserver?.disconnect();
  if (preference.matches || !('IntersectionObserver' in window)) {
    for (const element of elements) {
      element.removeAttribute('data-entered');
      if (element.dataset.arrive === 'waiting') element.dataset.arrive = '';
    }
    return;
  }

  // IntersectionObserver percentage margins are relative to WIDTH, even vertically.
  const inset = Math.round(innerHeight * .22);
  observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      finish(entry.target as HTMLElement, entry.boundingClientRect.top > innerHeight * .12);
    }
  }, { rootMargin: `0px 0px -${inset}px 0px` });

  const restored = scrollY > 0;
  for (const element of elements) {
    if (element.dataset.arrive === 'done') continue;
    if (restored && element.getClientRects().length && element.getBoundingClientRect().top < innerHeight - inset) {
      finish(element, false);
    } else {
      element.dataset.arrive = 'waiting';
      observer.observe(element);
    }
  }

  // The last lines of the footer can never cross the usual threshold on a tall screen.
  if (pageEnd) {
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
window.addEventListener('resize', observeArrivals);
preference.addEventListener('change', observeArrivals);
document.addEventListener('focusin', event => {
  if (!(event.target instanceof Element)) return;
  const element = event.target.closest<HTMLElement>('[data-arrive]');
  if (element) finish(element, false);
});
