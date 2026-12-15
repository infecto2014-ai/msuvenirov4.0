import { useEffect, useState } from 'preact/hooks';
import { findProduct } from '@/data/pricing';
import { giftImage, giftOption } from '@/data/photo-gifts';
import { readDesign } from '@/lib/editor-storage';
import type { EstimateItem } from '@/lib/estimate';
import type { GarmentKind } from '../garment/garment-prints';
import GarmentPreview from '../garment/GarmentPreview';
import { mugPhoto } from '../objects/ObjectPreview';

function Thumbnail({ item, index }: { item: EstimateItem; index: number }) {
  const { calc, design } = item;
  const [preview, setPreview] = useState('');
  useEffect(() => {
    setPreview('');
    if (!design) return;
    let active = true;
    let url = '';
    void readDesign(design.key).then(record => {
      if (active && record?.preview) {
        url = URL.createObjectURL(record.preview);
        setPreview(url);
      }
    }).catch(() => {});
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [design?.key]);
  const product = calc && findProduct(calc.cat, calc.product);
  let src = preview;
  if (!design && calc && product?.id === calc.product) {
    const { sel } = calc;
    const kinds: Partial<Record<string, GarmentKind | 'cotton'>> = {
      'tshirt-unisex': 'cotton', 'tshirt-kids': 'cotton', 'tshirt-sub': 'cotton',
      hoodie: 'hoodie', cap: 'cap', polo: 'polo', shopper: 'shopper', 'shopper-sub': 'shopper',
      'own-item': item.title === 'Своя одежда' ? 'own' : item.title === 'Своя форма' ? 'sport' : 'workwear',
    };
    const kind = Object.hasOwn(kinds, product.id) ? kinds[product.id] : undefined;
    if (kind) {
      const color = product.options?.find(group => group.id === 'color')?.choices.find(c => c.id === sel.options.color);
      return <GarmentPreview kind={kind} product={product.id} color={color}
        zone={{ id: String(sel.options.place1 ?? 'front'), label: '' }} />;
    }
    const gift = calc.cat === 'gifts' && giftOption(product.id, String(sel.options.variant ?? ''));
    src = gift ? giftImage(gift.image) : calc.cat === 'mugs'
      ? '/img/mug-finishes/' + mugPhoto(product, sel, false) + '.png' : product.image ?? '';
  }
  return src ? <img src={src} alt="" width="90" height="90" loading="lazy" /> : <>{String(index + 1).padStart(2, '0')}</>;
}

export default function CartThumbnail(props: { item: EstimateItem; index: number }) {
  return <div class="ce-thumb" aria-hidden="true"><Thumbnail {...props} /></div>;
}
