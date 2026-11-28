const section = document.querySelector<HTMLElement>('[data-merch-works]');
const grid = section?.querySelector<HTMLElement>('[data-works-grid]');
const dialog = section?.querySelector<HTMLDialogElement>('[data-merch-work-dialog]');

if (grid && !CSS.supports('reading-flow', 'grid-rows')) {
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

if (grid && dialog && typeof dialog.showModal === 'function') {
  const enlarged = dialog.querySelector('img')!;
  const title = dialog.querySelector('h3')!;
  const description = dialog.querySelector('p')!;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let trigger: HTMLAnchorElement | undefined;
  let openingMotion: Animation | undefined;

  grid.querySelectorAll('.work-photo').forEach((link) => link.setAttribute('aria-haspopup', 'dialog'));

  grid.addEventListener('click', (event) => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('.work-photo');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();

    const photo = link.querySelector('img')!;
    const bounds = photo.getBoundingClientRect();
    trigger = link;
    enlarged.alt = photo.alt;
    enlarged.width = Number(photo.getAttribute('width'));
    enlarged.height = Number(photo.getAttribute('height'));
    enlarged.style.setProperty('--work-preview', `url("${photo.currentSrc || photo.src}")`);
    enlarged.src = link.href;
    title.textContent = link.dataset.title ?? photo.alt;
    description.textContent = link.dataset.description ?? '';

    link.focus({ preventScroll: true });
    dialog.toggleAttribute('data-restore-gutter', innerWidth > document.documentElement.clientWidth);
    dialog.showModal();

    if (!reducedMotion.matches) {
      const destination = enlarged.getBoundingClientRect();
      const scale = Math.min(bounds.width / destination.width, bounds.height / destination.height, .95);
      const x = bounds.left + bounds.width / 2 - destination.left - destination.width / 2;
      const y = bounds.top + bounds.height / 2 - destination.top - destination.height / 2;
      openingMotion = enlarged.animate(
        [
          { transform: `translate(${x}px, ${y}px) scale(${scale})` },
          { transform: 'none' },
        ],
        { duration: 280, easing: 'cubic-bezier(.2,.7,.25,1)' },
      );
    }
  });

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });

  dialog.addEventListener('close', () => {
    openingMotion?.cancel();
    trigger?.focus({ preventScroll: true });
  });
}
