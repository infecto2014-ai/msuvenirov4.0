const root = document.querySelector<HTMLElement>('.prices')!;
const menu = root.querySelector<HTMLDetailsElement>('.price-menu')!;
const filters = root.querySelector<HTMLElement>('.price-filters')!;
const search = filters.querySelector<HTMLInputElement>('[type=search]')!;
const quantity = filters.querySelector<HTMLInputElement>('[type=number]')!;
const status = root.querySelector<HTMLElement>('.price-status')!;
const toolbar = root.querySelector<HTMLElement>('.price-tools')!;
const list = root.querySelector<HTMLElement>('.price-content')!;
const normalize = (value: string) => value.toLowerCase().replaceAll('ё', 'е')
  .replaceAll('дтф', 'dtf').replaceAll('3д', '3d').replace(/a(?=[3-6])/g, 'а');
const entries = Array.from(root.querySelectorAll<HTMLElement>('.price-list section'), section => {
  const title = section.querySelector('h2')!.textContent;
  const more = section.querySelector('details');
  const index = root.querySelector<HTMLAnchorElement>('.price-index a[href="#' + section.id + '"]')!;
  return {
    section, index, more, title: normalize(title ?? ''),
    text: normalize([title, section.dataset.tags, section.textContent].join(' ')),
    details: normalize(more?.textContent ?? ''),
  };
});

function filter() {
  const terms = normalize(search.value.trim()).replace(/^печать\s+на\s+/, '').split(/\s+/).filter(Boolean);
  for (const { section, index, title, text, more, details } of entries) {
    const visible = terms.every(term => text.includes(term));
    section.hidden = index.hidden = !visible;
    if (more && terms.length) {
      more.dataset.filtered ??= more.open ? 'open' : 'closed';
      more.open = visible && (more.dataset.filtered === 'open' || terms.some(term => !title.includes(term) && details.includes(term)));
    } else if (more?.hasAttribute('data-filtered')) {
      more.open = more.dataset.filtered === 'open';
      delete more.dataset.filtered;
    }
  }
  for (const group of root.querySelectorAll<HTMLElement>('.price-index div')) {
    group.hidden = !group.querySelector('a:not([hidden])');
  }
  updateStatus();
  if (toolbar.getBoundingClientRect().top <= 0) toolbar.scrollIntoView({ behavior: 'instant' });
}

function updateStatus() {
  const visible = entries.filter(entry => !entry.section.hidden);
  list.hidden = !visible.length;
  if (!visible.length) {
    status.textContent = 'Ничего не нашли. Попробуйте другое название или запросите расчёт ниже.';
    return;
  }
  const messages = search.value.trim() ? ['Найдено разделов — ' + visible.length] : [];
  if (!quantity.validity.valid) {
    messages.push('Укажите тираж целым числом от 1.');
  } else if (quantity.value && visible.length === 1) {
    const section = visible[0].section;
    if (section.querySelector('th[data-min], tr[data-run]') && !section.querySelector('.price-match')) {
      messages.push('Такого тиража в таблице нет. Уточните стоимость в мастерской.');
    }
  }
  status.textContent = messages.join(' · ');
}

function highlight() {
  const qty = quantity.valueAsNumber;
  const matches: HTMLTableCellElement[] = [];
  for (const cell of root.querySelectorAll('.price-match')) cell.classList.remove('price-match');
  if (Number.isInteger(qty)) {
    for (const cell of root.querySelectorAll<HTMLTableCellElement>('th[data-min]')) {
      if (qty < Number(cell.dataset.min) || qty > Number(cell.dataset.max)) continue;
      const table = cell.closest('table')!;
      for (const row of table.rows) row.cells[cell.cellIndex].classList.add('price-match');
      matches.push(cell);
    }
    for (const row of root.querySelectorAll<HTMLTableRowElement>('tr[data-run]')) {
      if (qty === Number(row.dataset.run)) for (const cell of row.cells) cell.classList.add('price-match');
    }
  }
  updateStatus();
  scrollToMatches(matches);
}

function scrollToMatches(matches: HTMLTableCellElement[]) {
  for (const column of matches) {
    const table = column.closest('table')!;
    const scroller = table.parentElement!;
    if (scroller.scrollWidth > scroller.clientWidth) {
      scroller.scrollLeft = column.offsetLeft - table.rows[0].cells[0].offsetWidth;
    }
  }
}

filters.hidden = false;
search.addEventListener('input', () => {
  filter();
  scrollToMatches(Array.from(root.querySelectorAll('thead .price-match')));
});
quantity.addEventListener('input', highlight);
root.querySelectorAll('details.price-more').forEach(details => details.addEventListener('toggle', () => {
  scrollToMatches(Array.from(details.querySelectorAll('thead .price-match')));
}));
menu.addEventListener('click', event => {
  if ((event.target as Element).closest('a')) {
    menu.open = false;
    search.value = '';
    filter();
    highlight();
  }
});
document.addEventListener('click', event => {
  if (!menu.contains(event.target as Node)) menu.open = false;
});
menu.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    menu.open = false;
    menu.querySelector('summary')!.focus();
  }
});
window.addEventListener('hashchange', () => {
  const target = document.getElementById(location.hash.slice(1));
  if (target?.hidden && list.contains(target)) {
    search.value = '';
    filter();
    target.scrollIntoView();
  }
});
if (search.value) filter();
if (quantity.value) highlight();
export {};
