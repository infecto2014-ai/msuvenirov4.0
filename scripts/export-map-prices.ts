// node_modules/.bin/vite-node --config vitest.config.ts scripts/export-map-prices.ts
// Local comparison file only. A partial replacement would delete other listings in Yandex Business.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { priceGroups } from '@/data/price-examples';
import { giftCards, giftImage } from '@/data/photo-gifts';
import { defaultSelection, findProduct } from '@/data/pricing';
import { site } from '@/data/site';

const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const ids = new Set<string>();

function offer(category: number, title: string, text: string, price: number, path: string, picture?: string) {
  const url = new URL(path, site.url);
  const id = createHash('sha256').update(url.href).digest('hex').slice(0, 20);
  if (ids.has(id) || url.origin !== site.url || !(price > 0) || !Number.isFinite(price)
    || (picture && !existsSync('public' + picture))) throw new Error('Проверьте позицию ' + title);
  ids.add(id);
  url.searchParams.set('utm_source', 'yandex_maps');
  return `<offer id="${id}">
  <name>${escape(title)}</name><vendor>${escape(site.name)}</vendor>
  <price>${price}</price><currencyId>RUB</currencyId><categoryId>${category}</categoryId>
  <url>${escape(url.href)}</url>${picture ? '<picture>' + escape(site.url + picture) + '</picture>' : ''}
  <description>${escape(text)}</description>
</offer>`;
}

const groups = [...priceGroups.map(g => g.title), 'Фотоподарки'];
const examples = priceGroups.flatMap((g, i) => g.items.map(item => {
  const run = item.qty + ' ' + item.unit;
  return offer(i + 1, item.title + ', ' + run, item.detail + '. Цена за ' + run, item.total, item.path);
}));
const gifts = giftCards.flatMap(card => card.options.map(o => {
  const p = findProduct('gifts', o.product);
  if (!p || p.id !== o.product) throw new Error(o.product);
  const sel = defaultSelection(p);
  sel.qty = 1;
  const params = new URLSearchParams({ calc: 'gifts:' + p.id, qty: '1' });
  if (o.variant) {
    if (!p.options?.find(g => g.id === 'variant')?.choices.some(c => c.id === o.variant)) throw new Error(o.variant);
    sel.options.variant = o.variant;
    params.set('variant', o.variant);
  }
  const q = p.quote(sel);
  if (q.error || q.from) throw new Error(o.product);
  return offer(groups.length, card.title + ', ' + o.label, o.copy, q.total, '/fotopodarki?' + params + '#calc', giftImage(o.image));
}));
const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Частичная выгрузка для сверки. Не заменяйте ею действующий каталог. -->
<yml_catalog date="${new Date().toISOString().slice(0, 16).replace('T', ' ')}"><shop>
<name>${escape(site.name)}</name><company>${escape(site.name)}</company><url>${site.url}</url>
<currencies><currency id="RUB" rate="1"/></currencies>
<categories>${groups.map((name, i) => '<category id="' + (i + 1) + '">' + escape(name) + '</category>').join('')}</categories>
<offers>
${[...examples, ...gifts].join('\n')}
</offers>
</shop></yml_catalog>
`;
mkdirSync('output', { recursive: true });
writeFileSync('output/map-prices-sample.xml', xml);
console.log('Частичный прайс для сверки, позиций — ' + ids.size + '. Не загружайте вместо полного каталога.');
