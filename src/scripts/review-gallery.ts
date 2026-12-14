export {};

const gallery = document.querySelector<HTMLElement>('[data-review-gallery]');
if (gallery) {
  const filters = gallery.querySelector<HTMLElement>('.gallery-filters')!;
  const grid = gallery.querySelector<HTMLElement>('.rg-grid')!;
  const count = gallery.querySelector<HTMLElement>('[data-rg-count]')!;
  const more = gallery.querySelector<HTMLButtonElement>('.gallery-more')!;
  const cards = [...grid.querySelectorAll<HTMLElement>('.rg-card')];
  const batch = 6;
  let subset = cards;
  let limit = batch;

  // Measure the actual line breaks after filtering, resizing or loading the font.
  function measure() {
    for (const card of subset.slice(0, limit)) {
      const quote = card.querySelector('blockquote')!;
      const text = quote.querySelector('p')!;
      card.querySelector('button')!.hidden = !quote.hasAttribute('data-expanded') && text.scrollHeight <= text.clientHeight + 1;
    }
  }

  function render() {
    const visible = subset.slice(0, limit);
    cards.forEach(card => {
      card.hidden = !visible.includes(card);
      card.toggleAttribute('data-featured', card === subset[0]);
    });
    more.hidden = limit >= subset.length;
    count.textContent = `Показано отзывов: ${visible.length} из ${subset.length}`;
    measure();
  }

  cards.forEach(card => {
    const toggle = card.querySelector('button')!;
    const quote = card.querySelector('blockquote')!;
    toggle.addEventListener('click', () => {
      const open = quote.toggleAttribute('data-expanded');
      toggle.setAttribute('aria-expanded', String(open));
      toggle.textContent = open ? 'Свернуть' : 'Читать целиком';
      if (!open) quote.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    });
  });
  const buttons = filters.querySelectorAll('button');
  buttons.forEach(button => button.addEventListener('click', () => {
    buttons.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    subset = cards.filter(card => !button.value || card.dataset.reviewSource === button.value);
    limit = batch;
    render();
  }));
  more.addEventListener('click', () => {
    const next = subset[limit];
    limit += batch;
    render();
    next.querySelector('a')!.focus({ preventScroll: true });
  });

  filters.hidden = false;
  grid.dataset.ready = '';
  render();
  if ('ResizeObserver' in window) new ResizeObserver(measure).observe(grid);
  document.fonts.ready.then(measure);
}
