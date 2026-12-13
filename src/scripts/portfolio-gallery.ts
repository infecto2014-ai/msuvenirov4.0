export {};

import { photoPresenter } from './photo-presenter';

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
  const filter = gallery.querySelector<HTMLElement>('[data-pf-filter]')!;
  const product = filter.querySelector<HTMLSelectElement>('[data-pf-product]')!;
  const selection = gallery.querySelector<HTMLElement>('[data-pf-selection]')!;
  const targetCard = () => cards.find(card => location.hash === `#${card.id}`);
  const still = () => staticMode || Boolean(product.value) || reduce.matches;
  let staticMode = false;
  let visible = cards.map((_, index) => index);
  let frame = 0;
  let current = 0;
  let opener: HTMLAnchorElement | undefined;
  const pad = (n: number) => String(n).padStart(2, '0');

  function updateProgress() {
    frame = 0;
    if (still()) return;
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
    if (!frame && !still()) frame = requestAnimationFrame(updateProgress);
  }

  function applyMode() {
    gallery!.toggleAttribute('data-static', still());
    mode.hidden = reduce.matches || Boolean(product.value);
    mode.textContent = staticMode ? 'Включить движение' : 'Обычная сетка';
    hint.textContent = still() ? 'Нажмите на фото, чтобы рассмотреть' : 'Листайте — колонки движутся навстречу';
    if (still()) counter.textContent = pad(1);
    else queueProgress();
  }

  function applyProduct() {
    visible = cards.flatMap((card, index) => {
      card.hidden = Boolean(product.value) && card.dataset.pfProduct !== product.value;
      return card.hidden ? [] : [index];
    });
    gallery!.toggleAttribute('data-filtered', Boolean(product.value));
    applyMode();
  }

  function saveLocation(hash: string) {
    history.replaceState({ ...history.state, pfProduct: product.value, pfStatic: staticMode }, '', hash);
  }

  function restoreLocation() {
    const card = targetCard();
    product.value = history.state?.pfProduct ?? '';
    if (card && product.value && card.dataset.pfProduct !== product.value) product.value = '';
    staticMode = Boolean(history.state?.pfStatic || card);
    applyProduct();
    if (card) {
      requestAnimationFrame(() => {
        card.focus({ preventScroll: true });
        card.scrollIntoView({ block: 'start', behavior: 'instant' });
      });
    }
  }

  function rememberWork(event: MouseEvent, card: HTMLElement) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (!(event.target as Element).closest('.pf-calc-link')) return;
    saveLocation(`#${card.id}`);
    return true;
  }

  filter.hidden = false;
  restoreLocation();
  window.addEventListener('popstate', restoreLocation);
  product.addEventListener('change', () => {
    applyProduct();
    saveLocation('#gallery');
    selection.textContent = `Найдено работ: ${visible.length}`;
    gallery.scrollIntoView({ block: 'start', behavior: 'instant' });
  });
  grid.addEventListener('click', event => {
    const card = (event.target as Element).closest<HTMLElement>('[data-pf-work]');
    if (card) rememberWork(event, card);
  });

  mode.addEventListener('click', () => {
    const top = gallery.getBoundingClientRect().top + scrollY;
    staticMode = !staticMode;
    applyMode();
    saveLocation('#gallery');
    scrollTo({ top, behavior: 'instant' });
  });
  grid.addEventListener('focusin', event => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('a');
    if (!link?.matches(':focus-visible') || still()) return;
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

  if (dialog && typeof dialog.showModal === 'function') {
    const template = dialog.querySelector<HTMLImageElement>('[data-pf-full]')!;
    const present = photoPresenter(template);
    const figure = template.closest('figure')!;
    const title = dialog.querySelector<HTMLElement>('#pf-photo-title')!;
    const caption = dialog.querySelector<HTMLElement>('[data-pf-caption]')!;
    const calculator = dialog.querySelector<HTMLAnchorElement>('[data-pf-calc]')!;
    const similar = dialog.querySelector<HTMLButtonElement>('[data-pf-similar]')!;
    const photoCount = dialog.querySelector<HTMLElement>('[data-pf-dialog-count]')!;
    const announcement = dialog.querySelector<HTMLElement>('[data-pf-announcement]')!;

    const showPhoto = (index: number) => {
      current = (index + visible.length) % visible.length;
      const cardIndex = visible[current];
      const link = photos[cardIndex];
      const thumb = link.querySelector('img')!;
      const full = present(thumb, link.href);
      title.textContent = link.dataset.title!;
      const card = cards[cardIndex];
      caption.textContent = card.querySelector('[data-pf-caption]')!.textContent;
      const calcLink = card.querySelector<HTMLAnchorElement>('.pf-calc-link');
      calculator.hidden = !calcLink;
      calculator.textContent = calcLink?.textContent ?? '';
      if (calcLink) calculator.href = calcLink.href;
      else calculator.removeAttribute('href');
      photoCount.textContent = `${pad(current + 1)} / ${pad(visible.length)}`;
      announcement.textContent = `Работа ${current + 1} из ${visible.length}. ${link.dataset.title}`;
      if (!reduce.matches) full.animate([{ opacity: .65 }, { opacity: 1 }], { duration: 200 });
    };

    photos.forEach(link => link.setAttribute('aria-haspopup', 'dialog'));
    grid.addEventListener('click', event => {
      const link = (event.target as Element).closest<HTMLAnchorElement>('[data-pf-photo]');
      if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      opener = link;
      showPhoto(visible.indexOf(Number(link.dataset.index)));
      dialog.showModal();
    });
    dialog.querySelector('[data-pf-prev]')!.addEventListener('click', () => showPhoto(current - 1));
    dialog.querySelector('[data-pf-next]')!.addEventListener('click', () => showPhoto(current + 1));
    dialog.addEventListener('keydown', event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      if ((event.target as Element).closest('.pf-calc-link')) return;
      event.preventDefault();
      showPhoto(current + (event.key === 'ArrowRight' ? 1 : -1));
    });
    dialog.addEventListener('click', event => {
      if (event.target === dialog) dialog.close();
      else if (rememberWork(event, cards[visible[current]])) {
        opener = undefined;
        dialog.close();
      }
    });
    similar.addEventListener('click', () => {
      const trigger = cards[visible[current]].querySelector<HTMLAnchorElement>('[data-pf-similar]')!;
      opener = undefined;
      dialog.close();
      // The order form can restore focus to this card after the photo dialog closes.
      trigger.click();
    });
    dialog.addEventListener('close', () => {
      opener?.focus({ preventScroll: true });
    });
    // Horizontal swipes navigate photos without blocking native vertical gestures.
    let touch: { x: number; y: number } | undefined;
    figure.addEventListener('touchstart', event => {
      if (!(event.target instanceof HTMLImageElement) || event.touches.length !== 1) { touch = undefined; return; }
      touch = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    }, { passive: true });
    figure.addEventListener('touchend', event => {
      if (!touch || !event.changedTouches.length) return;
      const dx = event.changedTouches[0].clientX - touch.x;
      const dy = event.changedTouches[0].clientY - touch.y;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) showPhoto(current + (dx < 0 ? 1 : -1));
      touch = undefined;
    }, { passive: true });
    figure.addEventListener('touchcancel', () => { touch = undefined; });
  }
}
