const section = document.querySelector<HTMLElement>('[data-merch-works]');
const grid = section?.querySelector<HTMLElement>('[data-works-grid]');

if (grid && !grid.classList.contains('works-mosaic') && !CSS.supports('reading-flow', 'grid-rows')) {
  const desktop = matchMedia('(min-width: 45rem)');
  const secondWide = grid.querySelector<HTMLElement>('.works-item--wide ~ .works-item--wide')!;
  const mobileNeighbor = secondWide.nextElementSibling;

  const arrange = () => {
    const focus = document.activeElement;
    grid.insertBefore(secondWide, desktop.matches ? null : mobileNeighbor);
    if (focus instanceof HTMLElement && secondWide.contains(focus)) {
      focus.focus({ preventScroll: true });
    }
  };

  arrange();
  desktop.addEventListener('change', arrange);
}

if (grid?.querySelector('.work-proof') && 'IntersectionObserver' in window) {
  const nearby = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    nearby.disconnect();
    // A failed enhancement leaves the photographs and native links in place.
    void import('./gallery-proof').then(({ exposeGallery }) => exposeGallery(grid)).catch(() => {});
  }, { rootMargin: '500px 0px' });
  nearby.observe(grid);
}

export {};
