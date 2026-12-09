import { findCategory } from '@/data/pricing';
import { giftCards, giftImage, ornaments } from '@/data/photo-gifts';
import ObjectCalculator from './ObjectCalculator';

const products = findCategory('gifts')!.products;

export default function PhotoGiftCalculator() {
  return <ObjectCalculator kind="gifts" products={products} preview={(product, selection) => {
    const card = product.id.startsWith('puzzle-') ? giftCards[0]
      : product.id === 'ball-metal' && String(selection.options.variant).startsWith('tinsel-') ? ornaments[2]
      : [...giftCards, ...ornaments].find(item => item.product === product.id);
    if (!card) return null;
    const heart = product.id === 'puzzle-heart';
    return <img src={giftImage(heart ? 'heart' : card.image)} alt={heart ? 'Фотопазл в форме сердца' : card.alt}
      width="768" height="512" loading="lazy" decoding="async" />;
  }} />;
}
