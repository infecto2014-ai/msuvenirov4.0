import { findProduct } from '@/data/pricing';
import { giftCards, giftImage, giftOption } from '@/data/photo-gifts';
import ObjectCalculator from './ObjectCalculator';
import CalcPicker from './CalcPicker';

const modelIds = new Set(giftCards.flatMap(card => card.options.map(option => option.product)));
const products = [...modelIds].map(id => findProduct('gifts', id)!);
const choices = giftCards.map(card => ({ id: card.id, label: card.title }));

export default function PhotoGiftCalculator() {
  return <ObjectCalculator kind="gifts" products={products} pickProduct={(productId, choose) => {
    const card = giftCards.find(item => item.options.some(option => option.product === productId))!;
    const models = card.options.filter((option, index, list) => list.findIndex(item => item.product === option.product) === index);
    return <div class="oc-product gift-pickers">
      <CalcPicker groupId="gift" label="Подарок" choices={choices} value={card.id}
        onChange={id => choose(giftCards.find(item => item.id === id)!.options[0].product)} />
      {models.length > 1 && <CalcPicker groupId="gift-model" label={card.id === 'pazly' ? 'Форма и размер' : 'Модель шара'}
        choices={models.map(option => ({ id: option.product, label: card.id === 'shary' && option.product === 'ball-metal' ? 'С фотовставкой, Ø80 мм' : option.label }))}
        value={productId} onChange={choose} />}
    </div>;
  }} preview={(product, selection) => {
    const option = giftOption(product.id, String(selection.options.variant ?? ''));
    if (option) return <img src={import.meta.env.BASE_URL.replace(/\/$/, '') + giftImage(option.image)}
      alt={option.alt} width="768" height="512" loading="lazy" decoding="async" />;
  }} />;
}
