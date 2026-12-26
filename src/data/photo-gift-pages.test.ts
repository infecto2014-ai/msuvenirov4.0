import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { objectSelection, objectUrlPreset } from '@/components/objects/object-model';
import { giftCards } from './photo-gifts';
import { giftPageOffers, giftPagePath, giftPagePhotos, giftPages } from './photo-gift-pages';
import { findProduct } from './pricing';

const expectedPresets: Record<string, string[]> = {
  '/podushki': ['pillow', 'pillow:second-side'],
  '/elochnye-shary': ['ball', ...['red', 'blue', 'green', 'gold', 'silver', 'tinsel-gold', 'tinsel-silver'].map(color => 'ball-metal:' + color)],
  '/pazly': ['puzzle-a5', 'puzzle-a4', 'puzzle-a3', 'puzzle-heart'],
  '/magnity': ['photo-magnet:square', 'photo-magnet:panorama'],
  '/breloki': ['keychain-acrylic'],
  '/vympely': ['pennant:gold', 'pennant:tricolor', 'pennant:blue'],
};

describe('Отдельные страницы фотоподарков', () => {
  it('использует уникальные маршруты, названия и описания', () => {
    expect(giftPages.map(giftPagePath)).toEqual(Object.keys(expectedPresets));
    for (const key of ['cardId', 'name', 'description'] as const) {
      expect(new Set(giftPages.map(page => page[key])).size).toBe(giftPages.length);
    }
  });

  it.each(giftPages)('открывает расчёт всех вариантов /$slug с указанной ценой', page => {
    const card = giftCards.find(item => item.id === page.cardId)!;
    const links = giftPageOffers(card).flatMap(offer => offer.rows);
    const presets = links.map(row => {
      const url = new URL(row.href, 'https://msuvenirov.ru');
      expect(url.pathname + url.hash).toBe('/fotopodarki#calc');
      const id = url.searchParams.get('calc')?.split(':')[1];
      const product = findProduct('gifts', id)!;
      const preset = objectUrlPreset(url.search, 'gifts', [product])!;
      const selection = objectSelection(product, preset);
      expect(selection.qty).toBe(1);
      expect(product.quote(selection)).toMatchObject({ total: row.price, unit: row.price });
      return [preset.product, preset.options.variant, ...(preset.options.extras ?? [])].filter(Boolean).join(':');
    });
    expect(presets).toEqual(expectedPresets[giftPagePath(page)]);
  });

  it.each(giftPages)('показывает существующие изображения в исходных пропорциях /$slug', async page => {
    const card = giftCards.find(item => item.id === page.cardId)!;
    const { cover, photos } = giftPagePhotos(page, card);
    for (const photo of [cover, ...photos]) {
      expect(photo.alt.trim()).not.toBe('');
      const metadata = await sharp('public' + photo.src).metadata();
      expect(metadata).toMatchObject({ width: photo.width, height: photo.height });
    }
  });
});
