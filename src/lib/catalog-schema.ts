import { applyGarmentPreset, type GarmentKind } from '@/components/garment/garment-prints';
import { objectDetails, objectSelection } from '@/components/objects/object-model';
import { applyServicePreset } from '@/components/services/service-selection';
import type { GarmentPage } from '@/data/garments/types';
import { findProduct, type Product, type Selection } from '@/data/pricing';
import { productSchema } from './schema';

type Page = { url: string; description: string; image: string };

// The offer is the entire configured run shown on first render, never a tier or area rate.
export function configuredProduct(page: Page, product: Product, selection: Selection = objectSelection(product), name = product.name) {
  const quote = product.quote(selection);
  if (quote.error || quote.from || selection.options.blank === 'own') {
    throw new Error('Нет точной цены изделия для ' + page.url);
  }
  const details = objectDetails(product, selection);
  return productSchema({
    ...page, name, qty: selection.qty, price: quote.total,
    description: [details, page.description].filter(Boolean).join('. '),
  });
}

export function catalogProducts(page: GarmentPage, kind: GarmentKind | undefined, image: string) {
  const tile = page.calc.tiles[0];
  if (tile.own) return [];
  const product = findProduct(page.calc.category, tile.product)!;
  if (product.id !== tile.product) throw new Error('Нет товара в прайсе для ' + page.slug);
  const preset = { options: tile.preset };
  const selection = kind ? applyGarmentPreset(kind, product, preset) : applyServicePreset(product, preset);
  return [configuredProduct(
    { url: page.slug, description: page.description, image }, product, selection,
    kind ? page.hero.priceLabel : tile.label,
  )];
}
