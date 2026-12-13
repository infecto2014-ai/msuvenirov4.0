const preference = matchMedia('(prefers-reduced-motion: reduce)');

if (document.body.classList.contains('home-landing')) {
  revealHome();
  observeSharedSections('.footer-name-line');
} else {
  observeSharedSections('[data-arrive]');
}

function revealHome() {
  if (preference.matches || !('IntersectionObserver' in window)) return;

  // Observe whole blocks. Scrolling starts each entrance once and never drives its progress.
  const blocks = document.querySelectorAll<HTMLElement>([
    '.season h2', '.season-link', '.series-intro h2', '.series-nav', '.series-intro .terms', '.series-links',
    '.showcase', '.works-header h2', '.works-header a', '.works-item',
    '.reviews-heading h2', '.reviews-all', '.reviews-desktop', '.review-story', '.reviews-ratings',
    '.why-title', '.why-figure', '.why-item', '.order-title', '.order-actions', '.ticket-slot',
    '.faq-title', '.faq-lead', '.faq-about', '.faq-item', '#merch-location-title',
    '.location-details', '.location-map', '.location-contacts', '.footer-brand', '.footer-contacts',
    '.footer-legal',
  ].join(','));

  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const block = entry.target as HTMLElement;
      // Leave visible content alone on initial load, anchor jumps and browser Back.
      // Deferred sections can have an empty rectangle before their first layout.
      const bounds = entry.boundingClientRect;
      if (!entry.isIntersecting && (bounds.height === 0 || bounds.top >= innerHeight)) {
        block.dataset.reveal = 'waiting';
        continue;
      }
      observer.unobserve(block);
      if (block.dataset.reveal && entry.isIntersecting && bounds.top > innerHeight * .35) {
        block.dataset.reveal = 'enter';
      } else {
        delete block.dataset.reveal;
      }
    }
  });
  blocks.forEach(block => observer.observe(block));

  document.addEventListener('focusin', event => {
    if (!(event.target instanceof Element)) return;
    const block = event.target.closest<HTMLElement>('[data-reveal]');
    if (!block) return;
    observer.unobserve(block);
    delete block.dataset.reveal;
  });

  preference.addEventListener('change', () => {
    observer.disconnect();
    blocks.forEach(block => delete block.dataset.reveal);
  }, { once: true });
}

// On the home page only the two footer lines use this effect.
function observeSharedSections(selector: string) {
  const elements = [...document.querySelectorAll<HTMLElement>(selector)];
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
    }
    if (preference.matches || !('IntersectionObserver' in window)) return;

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
    const element = event.target.closest<HTMLElement>(selector);
    if (element) finish(element, false);
  });
}
