import { expect, test } from 'vitest';
import { defaultSelection, findProduct } from '@/data/pricing';
import { cartEditUrl } from './cart-edit';
import type { EstimateItem } from './estimate';

function row(cat: string, product: string, title = ''): EstimateItem {
  const sel = defaultSelection(findProduct(cat, product)!);
  return { id: 'one & two', title, details: '', qty: sel.qty, unitPrice: 0, total: 0, calc: { cat, product, sel } };
}

test('корзина направляет позицию в её калькулятор, без параметров заказа в ссылке', () => {
  expect(cartEditUrl(row('textile', 'tshirt-kids'))).toBe('/pechat-na-futbolkah?edit=one%20%26%20two#tshirt-calc');
  expect(cartEditUrl(row('textile', 'own-item', 'Своя одежда'))).toBe('/pechat-na-svoey-odezhde?edit=one%20%26%20two#calc');
  expect(cartEditUrl(row('textile', 'own-item', 'Своя форма'))).toContain('/pechat-na-sportivnoy-forme?');
  expect(cartEditUrl(row('textile', 'own-item', 'Своя спецодежда'))).toContain('/pechat-na-specodezhde?');
  expect(cartEditUrl(row('transfers', 'sub-sheet'))).toContain('/dtf-pechat?');
  expect(cartEditUrl(row('gifts', 'pillow'))).toContain('/fotopodarki?');
  expect(cartEditUrl(row('cards', 'business-cards'))).toContain('/vizitki?');
  expect(cartEditUrl(row('wide', 'wide-print'))).toBe('/shirokoformatnaya-pechat?edit=one%20%26%20two#calc');
  const tee = row('textile', 'tshirt-sub');
  expect(cartEditUrl(tee)).toContain('/sublimacionnaya-pechat?');
  tee.calc!.sel.options.place1 = 'back';
  expect(cartEditUrl(tee)).toContain('/pechat-na-sportivnoy-forme?');
});

test('устаревшие и текстовые позиции не подменяются другим изделием', () => {
  const flyer = row('flyers', 'flyers');
  expect(cartEditUrl(flyer)).toContain('/poligrafiya?');
  flyer.calc!.sel.options.stock = 'legacy-115-300';
  expect(cartEditUrl(flyer)).toBeUndefined();
  expect(cartEditUrl(row('mugs', 'missing'))).toBeUndefined();
  expect(cartEditUrl({ ...flyer, calc: undefined })).toBeUndefined();
});
