export {};

const gallery = document.querySelector<HTMLElement>('[data-portfolio]');
const grid = gallery?.querySelector<HTMLElement>('[data-pf-grid]');
const dialog = document.querySelector<HTMLDialogElement>('[data-pf-dialog]');

if (gallery && grid) {
  const cards = [...grid.querySelectorAll<HTMLElement>('[data-pf-work]')];
  const photos = cards.map(card => card.querySelector<HTMLAnchorElement>('[data-pf-photo]')!);
  const mode = gallery.querySelector<HTMLButtonElement>('[data-pf-mode]')!;
  const hint = gallery.querySelector<HTMLElement>('[data-pf-hint]')!;
  const counter = gallery.querySelector<HTMLElement>('[data-pf-progress]')!;
  const meter = gallery.querySelector<HTMLElement>('[data-pf-meter]')!;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const toolbar = gallery.querySelector<HTMLElement>('.pf-toolbar')!;
  const nativeTimeline = CSS.supports('animation-timeline: view()');
  let staticMode = false;
  let frame = 0;
  let current = 0;
  let opener: HTMLAnchorElement | undefined;
  const pad = (n: number) => String(n).padStart(2, '0');

  function updateProgress() {
    frame = 0;
    if (staticMode || reduce.matches) return;
    const bounds = gallery!.getBoundingClientRect();
    const travel = Math.max(0, bounds.height - document.documentElement.clientHeight);
    const offset = Math.max(0, Math.min(-bounds.top, travel));
    const progress = travel ? offset / travel : 0;
    const count = pad(1 + Math.round(progress * (cards.length - 1)));
    if (counter.textContent !== count) counter.textContent = count;
    meter.style.transform = `scaleX(${progress})`;
    // Browsers without scroll timelines use the same start and end positions.
    if (!nativeTimeline) grid!.style.setProperty('--pf-offset', `${2 * offset}px`);
  }

  function queueProgress() {
    if (!frame && !staticMode && !reduce.matches) frame = requestAnimationFrame(updateProgress);
  }

  function applyMode() {
    gallery!.toggleAttribute('data-static', staticMode);
    mode.hidden = reduce.matches;
    mode.textContent = staticMode ? 'Включить движение' : 'Обычная сетка';
    hint.textContent = staticMode || reduce.matches ? 'Нажмите на фото, чтобы рассмотреть' : 'Листайте — колонки движутся навстречу';
    if (staticMode || reduce.matches) counter.textContent = pad(1);
    else queueProgress();
  }

  mode.addEventListener('click', () => {
    const top = gallery.getBoundingClientRect().top + scrollY;
    staticMode = !staticMode;
    applyMode();
    scrollTo({ top, behavior: 'instant' });
  });
  grid.addEventListener('focusin', event => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('a');
    if (!link?.matches(':focus-visible') || staticMode || reduce.matches) return;
    staticMode = true;
    applyMode();
    link.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  });
  reduce.addEventListener('change', applyMode);
  window.addEventListener('scroll', queueProgress, { passive: true });
  window.addEventListener('resize', queueProgress);
  const resize = new ResizeObserver(entries => {
    for (const entry of entries) {
      if (entry.target === toolbar) gallery.style.setProperty('--pf-toolbar-height', `${toolbar.offsetHeight}px`);
    }
    queueProgress();
  });
  resize.observe(gallery);
  resize.observe(toolbar);
  applyMode();

  if (dialog && typeof dialog.showModal === 'function') {
    const full = dialog.querySelector<HTMLImageElement>('[data-pf-full]')!;
    const title = dialog.querySelector<HTMLElement>('#pf-photo-title')!;
    const caption = dialog.querySelector<HTMLElement>('[data-pf-caption]')!;
    const calculator = dialog.querySelector<HTMLElement>('[data-pf-calc]')!;
    const photoCount = dialog.querySelector<HTMLElement>('[data-pf-dialog-count]')!;
    const announcement = dialog.querySelector<HTMLElement>('[data-pf-announcement]')!;

    const showPhoto = (index: number) => {
      current = (index + photos.length) % photos.length;
      const link = photos[current];
      const thumb = link.querySelector('img')!;
      full.src = link.href;
      full.alt = thumb.alt;
      full.width = thumb.width;
      full.height = thumb.height;
      title.textContent = link.dataset.title!;
      const card = cards[current];
      caption.textContent = card.querySelector('[data-pf-caption]')!.textContent;
      const calcLink = card.querySelector('.pf-calc-link');
      calculator.replaceChildren();
      if (calcLink) calculator.append(calcLink.cloneNode(true));
      photoCount.textContent = `${pad(current + 1)} / ${pad(photos.length)}`;
      announcement.textContent = `Работа ${current + 1} из ${photos.length}. ${link.dataset.title}`;
      // The thumbnail remains visible while a full photograph loads.
      full.style.backgroundImage = `url("${thumb.currentSrc || thumb.src}")`;
      full.style.backgroundSize = 'contain';
      full.style.backgroundPosition = 'center';
      full.style.backgroundRepeat = 'no-repeat';
      if (!reduce.matches) full.animate([{ opacity: .65 }, { opacity: 1 }], { duration: 200 });
    };

    photos.forEach(link => link.setAttribute('aria-haspopup', 'dialog'));
    grid.addEventListener('click', event => {
      const link = (event.target as Element).closest<HTMLAnchorElement>('[data-pf-photo]');
      if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      opener = link;
      showPhoto(Number(link.dataset.index));
      dialog.showModal();
    });
    dialog.querySelector('[data-pf-prev]')!.addEventListener('click', () => showPhoto(current - 1));
    dialog.querySelector('[data-pf-next]')!.addEventListener('click', () => showPhoto(current + 1));
    dialog.addEventListener('keydown', event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      showPhoto(current + (event.key === 'ArrowRight' ? 1 : -1));
    });
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener('close', () => {
      opener?.focus({ preventScroll: true });
    });
    // Horizontal swipes navigate photos without blocking native vertical gestures.
    let touch: { x: number; y: number } | undefined;
    full.addEventListener('touchstart', event => {
      if (event.touches.length !== 1) { touch = undefined; return; }
      touch = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    }, { passive: true });
    full.addEventListener('touchend', event => {
      if (!touch || !event.changedTouches.length) return;
      const dx = event.changedTouches[0].clientX - touch.x;
      const dy = event.changedTouches[0].clientY - touch.y;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) showPhoto(current + (dx < 0 ? 1 : -1));
      touch = undefined;
    }, { passive: true });
    full.addEventListener('touchcancel', () => { touch = undefined; });
  }
}
