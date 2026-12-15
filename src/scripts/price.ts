import { matchesPriceSearch, priceSearchIndex, priceSearchTerms } from '@/lib/price-search';

import { priceDestination, priceQuantity, type PriceRateTargets, type PriceTarget } from '@/lib/price-links';

const root = document.querySelector<HTMLElement>('.prices')!;
const menu = root.querySelector<HTMLDetailsElement>('.price-menu')!;
const filters = root.querySelector<HTMLElement>('.price-filters')!;
const search = filters.querySelector<HTMLInputElement>('[type=search]')!;
const clear = filters.querySelector<HTMLButtonElement>('.price-clear')!;
const quantity = filters.querySelector<HTMLInputElement>('[type=number]')!;
const status = root.querySelector<HTMLElement>('.price-status')!;
const results = root.querySelector<HTMLDetailsElement>('.price-results')!;
const empty = root.querySelector<HTMLElement>('.price-empty')!;
const toolbar = root.querySelector<HTMLElement>('.price-tools')!;
const list = root.querySelector<HTMLElement>('.price-content')!;
const phone = root.dataset.pricePhone!;
const emptyOrder = empty.querySelector<HTMLAnchorElement>('[data-order]')!;
const entries = Array.from(root.querySelectorAll<HTMLElement>('.price-list section'), section => {
  const title = section.querySelector('h2')!.textContent ?? '';
  const more = section.querySelector<HTMLDetailsElement>('.price-more');
  const index = root.querySelector<HTMLAnchorElement>('.price-index a[href="#' + section.id + '"]')!;
  const result = results.querySelector<HTMLAnchorElement>('a[href="#' + section.id + '"]')!;
  const banner = section.querySelector<HTMLAnchorElement>('.price-banner')!;
  const action = banner.querySelector('em')!;
  const rates = Array.from(section.querySelectorAll<HTMLElement>('[data-price-rate]'), element => {
    const targets = JSON.parse(element.dataset.priceRate!) as PriceRateTargets;
    return {
      element, targets, heading: priceSearchIndex(targets.title),
      variants: targets.variants.map(({ label, target }) => ({ index: priceSearchIndex(label), target })),
      link: element.querySelector<HTMLAnchorElement>('.price-estimate')!,
      hasRuns: Boolean(element.querySelector('th[data-min], tr[data-run]')),
    };
  });
  const fields = Array.from(section.querySelectorAll('.price-table h3, .price-table tbody th, .price-note'));
  const primaryText = [title, section.dataset.tags, ...fields
    .filter(field => !more?.contains(field)).map(field => field.textContent)].join(' ');
  const primary = priceSearchIndex(primaryText);
  return {
    section, index, result, more, primary, rates, banner, action,
    initialHref: banner.getAttribute('href')!, initialOrder: banner.dataset.order,
    full: more ? priceSearchIndex([primaryText, more.querySelector('summary')?.textContent,
      ...fields.filter(field => more.contains(field)).map(field => field.textContent)].join(' ')) : primary,
  };
});
let terms: string[] = [];

function setLink(link: HTMLAnchorElement, destination: { href: string; order?: string }) {
  link.setAttribute('href', destination.href);
  if (destination.order === undefined) delete link.dataset.order;
  else link.dataset.order = destination.order;
}

function score(index: ReturnType<typeof priceSearchIndex>, term: string) {
  if (!matchesPriceSearch([term], index)) return 0;
  return matchesPriceSearch([term], priceSearchIndex('своя вещь')) ? 3 : 1;
}

function rateChoice(rate: typeof entries[number]['rates'][number]) {
  const titleScore = terms.reduce((sum, term) => sum + score(rate.heading, term), 0);
  let best = { target: rate.targets.primary, score: titleScore, row: 0 };
  for (const [row, variant] of rate.variants.entries()) {
    const extra = terms.reduce((sum, term) => sum + (score(rate.heading, term) ? 0 : score(variant.index, term)), 0);
    if (titleScore + extra > best.score) best = { target: variant.target, score: titleScore + extra, row };
  }
  return best;
}

function updateLinks(qty: number | undefined) {
  emptyOrder.dataset.order = qty === undefined ? '' : `Тираж · ${qty} шт.`;
  for (const entry of entries) {
    if (entry.section.hidden) continue;
    let best: { target: PriceTarget; score: number } | undefined;
    for (const rate of entry.rates) {
      const match = rateChoice(rate);
      if (!best || match.score > best.score) best = match;
      const row = rate.element.querySelectorAll('tbody tr')[match.row];
      const hasPrice = Boolean(row?.querySelector('td.price-match'));
      rate.link.hidden = qty === undefined || !rate.hasRuns || hasPrice;
      if (!rate.link.hidden) {
        const destination = priceDestination(match.target, qty, phone);
        setLink(rate.link, destination);
        rate.link.textContent = destination.order === undefined ? 'Рассчитать этот тираж ↗' : 'Запросить расчёт тиража ↗';
      }
    }
    const selected = best?.target;
    const destination = selected && (qty !== undefined || selected.href)
      ? priceDestination(selected, qty, phone)
      : { href: entry.initialHref, order: entry.initialOrder };
    setLink(entry.banner, destination);
    entry.action.textContent = destination.order === undefined
      ? (selected?.href ? 'Рассчитать' : entry.banner.dataset.priceAction!)
      : (qty === undefined ? entry.banner.dataset.priceAction! : 'Запросить расчёт');
  }
}

function filter(keepToolbarInView = false) {
  terms = priceSearchTerms(search.value);
  clear.hidden = !search.value;
  for (const { section, index, result, primary, full, more } of entries) {
    const visible = matchesPriceSearch(terms, full);
    section.hidden = index.hidden = result.hidden = !visible;
    if (more && terms.length > 0) {
      more.dataset.filtered ??= more.open ? 'open' : 'closed';
      more.open = visible && (more.dataset.filtered === 'open' || !matchesPriceSearch(terms, primary));
    } else if (more?.hasAttribute('data-filtered')) {
      more.open = more.dataset.filtered === 'open';
      delete more.dataset.filtered;
    }
  }
  for (const group of root.querySelectorAll<HTMLElement>('.price-index div')) {
    group.hidden = !group.querySelector('a:not([hidden])');
  }
  updateStatus();
  if (keepToolbarInView && toolbar.getBoundingClientRect().top <= 0) toolbar.scrollIntoView({ behavior: 'instant' });
}

function updateStatus() {
  const visible = entries.filter(entry => !entry.section.hidden);
  const qty = priceQuantity(quantity.valueAsNumber);
  updateLinks(qty);
  list.hidden = !visible.length;
  empty.hidden = visible.length > 0;
  results.hidden = !terms.length || !visible.length;
  if (results.hidden) results.open = false;
  if (!visible.length) {
    status.textContent = 'Ничего не нашли.';
    return;
  }
  const messages = terms.length > 0 ? ['Найдено разделов — ' + visible.length] : [];
  if (!quantity.validity.valid || (quantity.value && qty === undefined)) {
    messages.push('Укажите тираж целым числом от 1 до 1 000 000.');
  } else if (qty !== undefined && visible.length === 1) {
    const { section, banner } = visible[0];
    if (section.querySelector('th[data-min], tr[data-run]') && !section.querySelector('td.price-match')) {
      messages.push(banner.dataset.order === undefined
        ? 'Этого тиража нет в таблице. Стоимость можно уточнить в калькуляторе.'
        : 'Этого тиража нет в таблице. Запросите расчёт для вашего количества.');
    }
  }
  status.textContent = messages.join(' · ');
}

function highlight() {
  const qty = priceQuantity(quantity.valueAsNumber);
  const matches: HTMLTableCellElement[] = [];
  for (const cell of root.querySelectorAll('.price-match')) cell.classList.remove('price-match');
  if (qty !== undefined) {
    for (const cell of root.querySelectorAll<HTMLTableCellElement>('th[data-min]')) {
      if (qty < Number(cell.dataset.min) || qty > Number(cell.dataset.max)) continue;
      const table = cell.closest('table')!;
      const priced = Array.from(table.rows).slice(1).map(row => row.cells[cell.cellIndex])
        .filter(item => item && item.textContent?.trim() !== '—');
      if (priced.length) {
        for (const item of priced) item.classList.add('price-match');
        cell.classList.add('price-match');
        matches.push(cell);
      }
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
function updateSearch() {
  filter(true);
  scrollToMatches(Array.from(root.querySelectorAll('thead .price-match')));
}
function clearSearch() {
  search.value = '';
  updateSearch();
  search.focus({ preventScroll: true });
}
search.addEventListener('input', updateSearch);
clear.addEventListener('click', clearSearch);
search.addEventListener('keydown', event => {
  if (event.isComposing) return;
  if (event.key === 'Escape' && search.value) {
    event.preventDefault();
    clearSearch();
  }
  if (event.key === 'Enter' && terms.length) {
    event.preventDefault();
    entries.find(entry => !entry.section.hidden)?.result.click();
  }
});
results.addEventListener('click', event => {
  const entry = entries.find(({ result }) => result === (event.target as Element).closest('a'));
  if (!entry || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  results.open = false;
  entry.section.focus({ preventScroll: true });
});
results.addEventListener('keydown', event => {
  if (event.key === 'Escape' && results.open) {
    event.preventDefault();
    results.open = false;
    results.querySelector('summary')!.focus();
  }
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
if (quantity.value) highlight();
if (search.value) filter();
