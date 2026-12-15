import { findProduct, notebookStockError } from '@/data/pricing';
import { getEstimate, type EstimateItem } from './estimate';

// Use the same calculators for adding and editing. Never put options or customer files in the URL.
function calculatorPath(item: EstimateItem) {
  const { calc } = item;
  if (!calc || item.design || findProduct(calc.cat, calc.product)?.id !== calc.product) return;
  const { product, sel } = calc;
  switch (calc.cat) {
    case 'mugs': return '/pechat-na-kruzhkah';
    case 'badges': return '/znachki';
    case 'stickers': return '/nakleyki';
    case 'wide': return '/shirokoformatnaya-pechat';
    case 'calendars': return '/kalendari';
    case 'gifts': return '/fotopodarki';
    case 'transfers': return '/dtf-pechat';
    case 'cards': return product === 'business-cards' ? '/vizitki' : undefined;
    case 'flyers':
      if (product === 'notebook' && !notebookStockError(sel.options)) return '/bloknoty';
      if (product === 'flyers' && sel.options.stock !== 'legacy-115-300') return '/poligrafiya';
      return;
    case 'textile':
      switch (product) {
        case 'tshirt-unisex':
        case 'tshirt-kids': return '/pechat-na-futbolkah';
        case 'hoodie': return '/pechat-na-hudi';
        case 'polo': return '/pechat-na-polo';
        case 'cap': return '/pechat-na-kepkah';
        case 'shopper': return '/pechat-na-shopperah';
        case 'own-item':
          if (item.title === 'Своя одежда') return '/pechat-na-svoey-odezhde';
          if (item.title === 'Своя форма') return '/pechat-na-sportivnoy-forme';
          if (item.title === 'Своя спецодежда') return '/pechat-na-specodezhde';
          return;
        case 'tshirt-sub':
        case 'shopper-sub':
          if (sel.options.place1) return product === 'tshirt-sub' ? '/pechat-na-sportivnoy-forme' : '/pechat-na-shopperah';
          return '/sublimacionnaya-pechat';
        case 'sub-print': return '/sublimacionnaya-pechat';
      }
  }
}

export function cartEditUrl(item: EstimateItem) {
  const path = calculatorPath(item);
  if (!path) return;
  const anchor = path === '/pechat-na-futbolkah' ? 'tshirt-calc' : 'calc';
  return path + '?edit=' + encodeURIComponent(item.id) + '#' + anchor;
}

export function cartPreset() {
  const id = new URLSearchParams(location.search).get('edit');
  if (!id) return;
  const row = getEstimate().find(item => item.id === id);
  const path = row && calculatorPath(row);
  if (!row?.calc || !path || path !== location.pathname.replace(/(\.html|\/)$/, '')) return;
  return { ...row.calc.sel, qty: row.qty, product: row.calc.product, itemId: row.id };
}
