import { enableMouseDragScroll } from './mouse-drag-scroll';
import { loopShowcase } from './showcase-loop';
import { animateShowcase } from './showcase-motion';

const rail = document.querySelector<HTMLElement>('[data-showcase]');
const dialog = document.querySelector<HTMLDialogElement>('[data-product-dialog]');

function revealPhoto(link: Element) {
  const template = link.querySelector('template');
  if (template) template.replaceWith(template.content);
}

if (rail && dialog) {
  const links = rail.querySelectorAll('.piece-link');
  if ('IntersectionObserver' in window) {
    // The looping strip can sit within native lazy loading's distance on first paint.
    // Wait for the section, then prepare the visible pieces and the next swipe.
    const nearby = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        revealPhoto(entry.target);
        nearby.unobserve(entry.target);
      }
    }, { root: rail, rootMargin: '0px 85%' });
    const approach = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      approach.disconnect();
      links.forEach(link => nearby.observe(link));
    }, { rootMargin: '240px 0px' });
    approach.observe(rail);
  } else {
    links.forEach(revealPhoto);
  }
  loopShowcase(rail);
  animateShowcase(rail);
  const controls = rail.closest('section')?.querySelector<HTMLElement>('[data-showcase-controls]');
  if (controls) {
    controls.hidden = false;
    controls.addEventListener('click', event => {
      const button = (event.target as Element).closest<HTMLButtonElement>('button[data-direction]');
      if (!button) return;
      rail.scrollBy({
        left: Number(button.dataset.direction) * rail.clientWidth * .85,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      });
    });
  }
  const title = dialog.querySelector('h3')!;
  const description = dialog.querySelector('p')!;
  const image = dialog.querySelector('img')!;
  const details = dialog.querySelector<HTMLAnchorElement>('[data-product-details]')!;
  const price = dialog.querySelector<HTMLAnchorElement>('[data-product-price]')!;
  const editor = dialog.querySelector<HTMLAnchorElement>('[data-product-editor]')!;
  const order = dialog.querySelector<HTMLButtonElement>('[data-order-product]')!;
  let opener: HTMLAnchorElement | undefined;

  const wasDragged = enableMouseDragScroll(rail);

  rail.addEventListener('click', (event) => {
    if (wasDragged(event)) {
      event.preventDefault();
      return;
    }
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    const link = (event.target as Element).closest<HTMLAnchorElement>('a[data-description]');
    if (!link || typeof dialog.showModal !== 'function') return;
    event.preventDefault();

    const label = link.getAttribute('aria-label') ?? '';
    revealPhoto(link);
    const productImage = link.querySelector('img')!;
    title.textContent = label;
    description.textContent = link.dataset.description ?? '';
    image.alt = productImage.alt;
    image.src = productImage.currentSrc || productImage.src;
    details.hidden = link.protocol === 'tel:';
    details.href = link.href;
    price.hidden = !link.dataset.calc;
    if (link.dataset.calc) price.setAttribute('href', link.dataset.calc);
    else price.removeAttribute('href');
    order.textContent = link.dataset.calc ? 'Обсудить заказ' : 'Запросить цену';
    editor.hidden = !link.dataset.editor;
    if (link.dataset.editor) editor.href = link.dataset.editor;
    else editor.removeAttribute('href');
    order.dataset.orderProduct = label;
    opener = link;
    link.focus({ preventScroll: true });
    dialog.showModal();
  });

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });

  order.addEventListener('click', () => {
    dialog.close();
    opener?.focus({ preventScroll: true });
  });
}
