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

const motion = matchMedia('(prefers-reduced-motion: no-preference)');

if (grid && 'IntersectionObserver' in window) {
  const nearby = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    nearby.disconnect();
    // A failed enhancement leaves the photographs and native links in place.
    void import('./gallery-proof').then(({ exposeGallery }) => exposeGallery(grid)).catch(() => {});
  }, { rootMargin: '500px 0px' });
  nearby.observe(grid);
}

if (grid && dialog && typeof dialog.showModal === 'function') {
  const enlarged = dialog.querySelector('img')!;
  const title = dialog.querySelector('h3')!;
  const description = dialog.querySelector('p')!;
  const form = dialog.querySelector('form')!;
  let trigger: HTMLAnchorElement | undefined;
  let flight: Animation | undefined;
  let closing = false;

  function transition(closingPhoto: boolean) {
    flight?.cancel();
    const thumb = trigger?.querySelector(':scope > img') as HTMLImageElement | null;
    if (!motion.matches || !thumb) return;
    const box = trigger!.getBoundingClientRect();
    const dest = enlarged.getBoundingClientRect();
    if (!dest.width || !dest.height) return;
    dialog!.setAttribute('data-transit', '');

    // Scale the uncropped photograph, then reproduce the thumbnail's object-position.
    const scale = Math.max(box.width / dest.width, box.height / dest.height);
    const [px, py] = getComputedStyle(thumb).objectPosition.split(' ').map(parseFloat);
    const cropX = Math.max(0, dest.width - box.width / scale);
    const cropY = Math.max(0, dest.height - box.height / scale);
    const left = cropX * px / 100;
    const top = cropY * py / 100;
    const x = box.left - dest.left - left * scale;
    const y = box.top - dest.top - top * scale;
    const frames = [
      { transform: `translate(${x}px,${y}px) scale(${scale})`,
        clipPath: `inset(${top}px ${cropX - left}px ${cropY - top}px ${left}px)` },
      { transform: 'none', clipPath: 'inset(0px 0px 0px 0px)' },
    ];
    flight = enlarged.animate(closingPhoto ? frames.reverse() : frames, {
      duration: closingPhoto ? 340 : 520, easing: 'cubic-bezier(.3,.04,.14,1)', fill: 'backwards',
    });
    return flight;
  }

  function dismiss() {
    if (closing) return;
    closing = true;
    dialog!.setAttribute('data-closing', '');
    let animation: Animation | undefined;
    if (motion.matches && flight?.playState === 'running') {
      animation = flight;
      animation.reverse();
    } else {
      animation = transition(true);
    }
    if (animation) animation.finished.then(() => dialog!.close(), () => dialog!.close());
    else dialog!.close();
  }

  grid.querySelectorAll('.work-photo').forEach(link => link.setAttribute('aria-haspopup', 'dialog'));
  grid.addEventListener('click', event => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('.work-photo');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const photo = link.querySelector<HTMLImageElement>(':scope > img')!;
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
    const opening = transition(false);
    opening?.finished.then(() => {
      if (!closing) dialog.removeAttribute('data-transit');
    }, () => {});
  });

  form.addEventListener('submit', event => { event.preventDefault(); dismiss(); });
  motion.addEventListener('change', () => {
    if (motion.matches) return;
    flight?.cancel();
    dialog.removeAttribute('data-transit');
  });
  dialog.addEventListener('cancel', event => { event.preventDefault(); dismiss(); });
  dialog.addEventListener('click', event => { if (event.target === dialog) dismiss(); });
  dialog.addEventListener('close', () => {
    flight?.cancel();
    closing = false;
    dialog.removeAttribute('data-closing');
    dialog.removeAttribute('data-transit');
    trigger?.focus({ preventScroll: true });
  });
}
