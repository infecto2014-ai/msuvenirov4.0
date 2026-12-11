import { site } from '@/data/site';
import { findProduct } from '@/data/pricing';
import { editorVariants } from './editor-catalog';

export function editorUrl(product: string, color?: string, quantity?: number) {
  const params = new URLSearchParams({ product });
  if (color) params.set('color', color);
  if (quantity) params.set('quantity', String(quantity));
  return site.constructorUrl + '?' + params;
}

export function editorForSelection(product: string, options: Record<string, string | string[]>, quantity: number, placement?: { side?: string; format?: string }) {
  if (product === 'mug') {
    if (options.variant === 'white') return editorUrl('mug', undefined, quantity);
    if (options.variant === 'chameleon') return editorUrl('mug-chameleon', undefined, quantity);
    return null;
  }
  const gift = editorVariants.find(item => item.product === product && (!item.variant || item.variant === options.variant));
  if (gift) return editorUrl(gift.model, gift.color, quantity);
  const model = { 'tshirt-unisex': 'tshirt', hoodie: 'hoodie', shopper: 'shopper', cap: 'cap' }[product];
  const color = options.color;
  if (!model || options.blank === 'own' || typeof color !== 'string') return null;
  const supported = findProduct('textile', product)?.options?.find(group => group.id === 'color')?.choices.some(c => c.id === color);
  if (!supported || placement?.side === 'hood' || (model === 'cap' && placement?.side === 'back')) return null;
  const url = editorUrl(model, color, quantity);
  if (!placement?.side) return url;
  const side = model === 'cap' && placement.side === 'side' ? 'left-panel' :
    ({ both: 'left', sleeve: 'left', 'right-sleeve': 'right' } as Record<string, string>)[placement.side] ?? placement.side;
  const params = new URLSearchParams({ side });
  if (placement.format) {
    params.set('format', placement.format);
    const formats = Object.entries(options).flatMap(([key, value]) =>
      /^print\d+$/.test(key) && typeof value === 'string' && value !== 'none' ? [value] : []);
    if (formats.length > 1) params.set('prints', formats.join(','));
  }
  return url + '&' + params;
}

export function editDesignUrl(id: string) {
  return site.constructorUrl + '?item=' + encodeURIComponent(id);
}

export function calculatorReturnState() {
  const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  return navigation?.type === 'back_forward' ? history.state : null;
}

export function syncEditorLinks(href: string | null | false) {
  document.querySelectorAll<HTMLAnchorElement>('[data-selection-editor]').forEach(link => {
    link.hidden = !href;
    if (href) link.href = href;
    else link.removeAttribute('href');
  });
}

