import { defaultSelection, findProduct, type Selection } from '@/data/pricing';

const base = import.meta.env.BASE_URL.replace(/\/$/, '');

export function offer(category: string, id: string, page: string, options: Selection['options'] = {}, anchor = 'calc') {
  const product = findProduct(category, id)!;
  const selection = defaultSelection(product);
  const quote = product.quote({ ...selection, qty: 1, options: { ...selection.options, ...options } });
  if (product.id !== id || quote.error || quote.from || !Number.isFinite(quote.total) || quote.total <= 0) throw new Error('Проверьте цену подарка ' + id);
  const params = new URLSearchParams({ calc: `${category}:${id}`, qty: '1' });
  if (typeof options.variant === 'string') params.set('variant', options.variant);
  if (Array.isArray(options.extras)) options.extras.forEach(extra => params.append('extra', extra));
  return { price: quote.total, href: `${base}${page}?${params}#${anchor}` };
}

export const boxedMug = {
  ...offer('mugs', 'mug', '/pechat-na-kruzhkah', { variant: 'white', extras: ['mug-box'] }),
  name: 'Кружка с фото в коробке',
  image: `${base}/img/photo-gifts/mug-box.webp`,
  alt: 'Белая кружка с еловым принтом рядом с открытой коробкой',
};
