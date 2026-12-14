export {};

import { photoPresenter } from './photo-presenter';

const gallery = document.querySelector<HTMLElement>('[data-portfolio]');
const grid = gallery?.querySelector<HTMLElement>('[data-pf-grid]');
const dialog = document.querySelector<HTMLDialogElement>('[data-pf-dialog]');

if (gallery && grid) {
  const cards = [...grid.querySelectorAll<HTMLElement>('[data-pf-work]')];
  const photos = cards.map(card => card.querySelector<HTMLAnchorElement>('[data-pf-photo]')!);
  const filter = gallery.querySelector<HTMLElement>('[data-pf-filter]')!;
  const product = filter.querySelector<HTMLSelectElement>('[data-pf-product]')!;
  const shortcuts = [...filter.querySelectorAll('button')];
  const selection = gallery.querySelector<HTMLElement>('[data-pf-selection]')!;
  const more = gallery.querySelector<HTMLButtonElement>('[data-pf-more]')!;
  const batch = 12;
  let limit = batch;
  let visible: number[] = [];
  let current = 0;
  let opener: HTMLAnchorElement | undefined;
  const pad = (n: number) => String(n).padStart(2, '0');

  function render() {
    visible = [];
    cards.forEach((card, index) => {
      const match = !product.value || card.dataset.pfProduct === product.value;
      if (match) visible.push(index);
      card.hidden = !match || visible.length > limit;
    });
    shortcuts.forEach(button => button.setAttribute('aria-pressed', String(button.value === product.value)));
    selection.textContent = `${Math.min(limit, visible.length)} из ${visible.length}`;
    more.hidden = limit >= visible.length;
  }

  function saveLocation(hash: string) {
    history.replaceState({ ...history.state, pfProduct: product.value, pfLimit: limit }, '', hash);
  }

  function restoreLocation() {
    const card = cards.find(item => location.hash === '#' + item.id);
    product.value = history.state?.pfProduct ?? '';
    if (card && product.value && card.dataset.pfProduct !== product.value) product.value = '';
    limit = history.state?.pfLimit || batch;
    render();
    if (card) {
      if (card.hidden) {
        limit = batch * Math.ceil((visible.indexOf(cards.indexOf(card)) + 1) / batch);
        render();
      }
      card.focus({ preventScroll: true });
      card.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  }

  function applyProduct() {
    limit = batch;
    render();
    saveLocation('#gallery');
  }

  filter.hidden = false;
  restoreLocation();
  window.addEventListener('popstate', restoreLocation);
  product.addEventListener('change', applyProduct);
  shortcuts.forEach(button => button.addEventListener('click', () => {
    product.value = button.value;
    applyProduct();
  }));
  more.addEventListener('click', () => {
    const next = photos[visible[limit]];
    limit += batch;
    render();
    saveLocation('#gallery');
    next.focus({ preventScroll: true });
  });

  function rememberWork(event: MouseEvent, card: HTMLElement) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (!(event.target as Element).closest('.pf-calc-link')) return;
    saveLocation(`#${card.id}`);
    return true;
  }

  grid.addEventListener('click', event => {
    const card = (event.target as Element).closest<HTMLElement>('[data-pf-work]');
    if (card) rememberWork(event, card);
  });

  if (dialog && typeof dialog.showModal === 'function') {
    const template = dialog.querySelector<HTMLImageElement>('[data-pf-full]')!;
    const present = photoPresenter(template);
    const figure = template.closest('figure')!;
    const title = dialog.querySelector<HTMLElement>('#pf-photo-title')!;
    const caption = dialog.querySelector<HTMLElement>('[data-pf-caption]')!;
    const calculator = dialog.querySelector<HTMLAnchorElement>('[data-pf-calc]')!;
    const similar = dialog.querySelector<HTMLButtonElement>('[data-pf-similar]')!;
    const photoCount = dialog.querySelector<HTMLElement>('[data-pf-dialog-count]')!;
    const navigation = dialog.querySelector<HTMLElement>('.pf-dialog-nav')!;
    const announcement = dialog.querySelector<HTMLElement>('[data-pf-announcement]')!;

    const showPhoto = (index: number) => {
      current = (index + visible.length) % visible.length;
      const cardIndex = visible[current];
      const link = photos[cardIndex];
      const thumb = link.querySelector('img')!;
      present(thumb, link.href);
      title.textContent = link.dataset.title!;
      const card = cards[cardIndex];
      caption.textContent = card.querySelector('[data-pf-caption]')!.textContent;
      const calcLink = card.querySelector<HTMLAnchorElement>('.pf-calc-link');
      calculator.hidden = !calcLink;
      calculator.textContent = calcLink?.textContent ?? '';
      if (calcLink) calculator.href = calcLink.href;
      else calculator.removeAttribute('href');
      navigation.hidden = visible.length < 2;
      photoCount.textContent = `${pad(current + 1)} / ${pad(visible.length)}`;
      announcement.textContent = `Работа ${current + 1} из ${visible.length}. ${link.dataset.title}`;
    };

    // Only collapse captions when both actions are available in the photo dialog.
    grid.dataset.enhanced = '';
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
      dialog.close();
      opener?.focus({ preventScroll: true });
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
