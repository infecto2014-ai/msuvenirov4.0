// What a clothing page takes from the shared data: works by tag, reviews by words, questions from services.ts,
// and the price of a ready-made variant exactly as the calculator quotes it.
import { colorChoices, findProduct } from '../pricing';
import { portfolio } from '../portfolio';
import { reviews } from '../reviews';
import { services } from '../services';
import { homeReviews } from '../home';
import { applyPreset, tileProducts } from '@/lib/calc-preset';
import type { Faq, PortfolioItem, Review } from '../types';
import type { GarmentPage, GarmentPreset } from './types';

/** price of a variant exactly as the calculator quotes it after «Настроить в калькуляторе» */
export function presetPrice(preset: GarmentPreset, category: string): { unit: number; total: number } {
  const p = findProduct(category, preset.product)!;
  const q = p.quote(applyPreset(p, { options: preset.options, dims: preset.dims, qty: preset.qty }));
  return { unit: q.unit, total: q.total };
}

/**
 * real works: the page's `works` files in their order, else those with the page's tag; the cup with the rude print
 * (portfolio-14) never goes to the site
 */
export const garmentWorks = (page: GarmentPage): PortfolioItem[] => {
  const ok = (w: PortfolioItem) => !w.src.includes('portfolio-14.');
  if (page.works) return page.works.map((src) => portfolio.find((w) => w.src === src)).filter((w): w is PortfolioItem => !!w && ok(w));
  return portfolio.filter((w) => w.tags.includes(page.worksTag) && ok(w));
};

/**
 * up to six reviews that mention the garment; if there are fewer than three, the rest comes from the home selection
 * and `topped` is true (the heading is «Отзывы клиентов» either way)
 */
export const garmentReviews = (page: GarmentPage): { items: Review[]; topped: boolean } => {
  const about = reviews.filter((r) => page.reviewWords.some((w) => r.text.toLowerCase().includes(w))).slice(0, 6);
  if (about.length >= 3) return { items: about, topped: false };
  const rest = homeReviews.filter((r) => !about.includes(r));
  return { items: [...about, ...rest].slice(0, 3), topped: true };
};

/** the page's questions: its own `faq` if given, else its entry of services.ts */
export const garmentFaq = (page: GarmentPage): Faq[] => page.faq ?? services.find((s) => s.slug === page.faqSlug)?.faq ?? [];

/** the cheapest product of the page's tiles with a print — the first screen's «от» */
export const garmentFrom = (page: GarmentPage): number =>
  Math.min(...tileProducts(page.calc.tiles).map((id) => findProduct(page.calc.category, id)!.fromPrice));

/** Find the real first run behind a textile headline, including blank and print tiers. */
export function garmentFromTerms(page: GarmentPage) {
  const price = garmentFrom(page);
  for (const id of tileProducts(page.calc.tiles)) {
    const product = findProduct(page.calc.category, id);
    if (!product || product.id !== id || product.fromPrice !== price) continue;
    const formats = product.options?.find(group => group.id === 'print1')?.choices ?? [];
    for (const format of formats) {
      const selection = applyPreset(product, { options: { print1: format.id } });
      const tier = product.ladder?.(selection).find(t => t.price === price && t.from >= product.qty.min);
      if (tier && product.quote({ ...selection, qty: tier.from }).unit === price) {
        const run = product.qty.individualAbove ? tier.from + '–' + product.qty.max : 'от ' + tier.from;
        return { id, format: format.label, run };
      }
    }
  }
  throw new Error('Нет подтверждённого тиража для ' + page.slug);
}

/** the colour list of «Подробнее»: colours of `colors.product` in pricing.ts, «в наличии» or «от N шт» by its rules */
export const garmentColors = (page: GarmentPage): { id: string; label: string; swatch?: string; note: string; free: boolean }[] =>
  page.colors
    ? colorChoices(page.calc.category, page.colors.product).map((c) => ({
        id: c.id,
        label: c.label,
        swatch: c.swatch,
        free: c.min <= 1,
        note: c.min <= 1 ? 'в наличии' : `от ${c.min} шт`,
      }))
    : [];
