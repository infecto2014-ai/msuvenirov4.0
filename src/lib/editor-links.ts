import { site } from '@/data/site';
import { GARMENT_COLORS } from '@/data/pricing';

export function editorUrl(product: string, color?: string, quantity?: number) {
  const params = new URLSearchParams({ product });
  if (color) params.set('color', color);
  if (quantity) params.set('quantity', String(quantity));
  return site.constructorUrl + '?' + params;
}

export function editorForSelection(product: string, options: Record<string, string | string[]>, quantity: number) {
  if (product === 'mug') {
    if (options.variant === 'white') return editorUrl('mug', undefined, quantity);
    if (options.variant === 'chameleon') return editorUrl('mug-chameleon', undefined, quantity);
    return null;
  }
  const model = { 'tshirt-unisex': 'tshirt', hoodie: 'hoodie', shopper: 'shopper' }[product];
  const color = options.color;
  if (!model || options.blank === 'own' || typeof color !== 'string') return null;
  const supported = GARMENT_COLORS.some(c => c.id === color);
  return supported ? editorUrl(model, color, quantity) : null;
}

export function editDesignUrl(id: string) {
  return site.constructorUrl + '?item=' + encodeURIComponent(id);
}

export function syncEditorLinks(href: string | null | false) {
  document.querySelectorAll<HTMLAnchorElement>('[data-selection-editor]').forEach(link => {
    link.hidden = !href;
    link.closest('.catalog-constructor')?.toggleAttribute('hidden', !href);
    if (href) link.href = href;
    else link.removeAttribute('href');
  });
}

