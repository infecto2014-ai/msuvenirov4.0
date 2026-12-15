import { applyGarmentPreset, type GarmentKind } from '@/components/garment/garment-prints';
import { objectDetails, objectQuote, objectSelection } from '@/components/objects/object-model';
import type { GarmentPage } from '@/data/garments/types';
import { defaultSelection, findProduct, type Product, type Selection } from '@/data/pricing';
import { site } from '@/data/site';
import { productSchema, type ProductFacts } from './schema';

type Page = { url: string; description: string; image: string };

// Confirmed for these made-to-order items only. An available blank is not a stock signal.
const confirmed: Partial<Record<string, ProductFacts>> = {
  'business-cards': { brand: site.name, availability: 'InStock' },
  notebook: { brand: site.name, availability: 'InStock' },
  hoodie: { brand: site.name, availability: 'InStock' },
  polo: { brand: site.name, availability: 'InStock' },
  cap: { brand: 'TEXTILLER', availability: 'InStock' },
};

// The offer is the entire configured run shown on first render, never a tier or area rate.
export function configuredProduct(page: Page, product: Product, selection: Selection = objectSelection(product), name = product.name) {
  const run = objectQuote(product, selection, String(selection.qty));
  if (run.status !== 'priced' || run.qty !== selection.qty || run.quote.from || selection.options.blank === 'own') {
    throw new Error('Нет точной цены изделия для ' + page.url);
  }
  const facts = confirmed[product.id];
  const initial = defaultSelection(product);
  // A stock confirmation only covers the initial configuration, never another colour or run.
  const matches = selection.qty === initial.qty && Object.entries(initial.options)
    .every(([key, value]) => JSON.stringify(selection.options[key]) === JSON.stringify(value));
  const details = objectDetails(product, selection);
  // Keep the priced format or print side in the title even when the description is omitted.
  if (product.id === 'business-cards' || product.id === 'notebook') {
    const variant = product.options?.find(group => group.id === 'variant')?.choices
      .find(choice => choice.id === selection.options.variant);
    if (!variant) throw new Error('Нет варианта печати для ' + page.url);
    name += ', ' + (product.id === 'business-cards' ? variant.label.toLowerCase() + ' печать' : variant.label);
  }
  return productSchema({
    ...page, brand: facts?.brand, availability: matches ? facts?.availability : undefined, name, qty: selection.qty, price: run.quote.total,
    description: [details, page.description].filter(Boolean).join('. '),
  });
}

export function catalogProducts(page: GarmentPage, kind: GarmentKind | undefined, image: string) {
  const tile = page.calc.tiles[0];
  // Mixed catalogs and printing on a customer's garment are not single-product pages.
  if (!kind || tile.own || page.calc.tiles.some(item => !item.own && item.product !== tile.product)) return [];
  const product = findProduct(page.calc.category, tile.product);
  if (product?.id !== tile.product) throw new Error('Нет товара в прайсе для ' + page.slug);
  const preset = { options: tile.preset };
  const selection = applyGarmentPreset(kind, product, preset);
  return [configuredProduct(
    { url: page.slug, description: page.description, image }, product, selection,
    page.hero.priceLabel,
  )];
}
