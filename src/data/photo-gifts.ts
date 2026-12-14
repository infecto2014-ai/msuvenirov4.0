import { defaultSelection, findProduct } from './pricing';

export const giftImage = (name: string) => `/img/photo-gifts/${name}.webp`;

export interface GiftOption {
  label: string;
  product: string;
  variant?: string;
  image: string;
  alt: string;
  copy: string;
}

export function giftOffer(option: GiftOption) {
  const product = findProduct('gifts', option.product);
  if (!product || product.id !== option.product) throw new Error('Нет подарка ' + option.product);
  const selection = defaultSelection(product);
  const params = new URLSearchParams({ calc: 'gifts:' + product.id });
  if (option.variant) {
    const variants = product.options?.find(group => group.id === 'variant');
    if (!variants?.choices.some(choice => choice.id === option.variant)) {
      throw new Error('Нет варианта подарка ' + product.id + ': ' + option.variant);
    }
    selection.options.variant = option.variant;
    params.set('variant', option.variant);
  }
  const quote = product.quote(selection);
  if (selection.qty !== 1 || quote.error || quote.from || !Number.isFinite(quote.total) ||
      quote.total <= 0 || quote.total !== quote.unit) {
    throw new Error('Проверьте цену подарка ' + product.id);
  }
  return { product, selection, price: quote.total, url: '/fotopodarki?' + params };
}

export interface GiftCard {
  id: string;
  title: string;
  options: GiftOption[];
}

const puzzlePhoto = { image: 'puzzle', alt: 'Прямоугольный фотопазл со снимком отца и дочери у моря' };

export const giftCards: GiftCard[] = [
  { id: 'pazly', title: 'Пазл', options: [
    { ...puzzlePhoto, label: 'А5', product: 'puzzle-a5', copy: 'Небольшой пазл А5 подойдёт для портрета крупным планом. Напечатаем ваш снимок на деталях, чтобы фотографию можно было собрать в подарок.' },
    { ...puzzlePhoto, label: 'А4', product: 'puzzle-a4', copy: 'На фотопазле А4 хорошо смотрятся парные портреты и кадры из путешествия. Выберите снимок, где лица хорошо видны.' },
    { ...puzzlePhoto, label: 'А3', product: 'puzzle-a3', copy: 'Большой пазл А3 даёт больше места общему семейному снимку или пейзажу. Для печати пришлите исходную фотографию в полном размере.' },
    { label: 'Сердце', product: 'puzzle-heart', image: 'heart', alt: 'Фотопазл в форме сердца с портретом пары', copy: 'Пазл в форме сердца можно подарить на годовщину. Выберите фото с небольшим запасом по краям, чтобы оба лица поместились внутри контура.' },
  ] },
  { id: 'podushka', title: 'Подушка с фото', options: [
    { label: '40 × 40 см', product: 'pillow', image: 'cushion', alt: 'Белая подушка с небольшим квадратным портретом золотистого ретривера по центру', copy: 'На белой наволочке из габардина напечатаем портрет, рисунок или коллаж. Размер подушки 40 × 40 см, внутри синтепон. Наволочка снимается на молнии. Для оборота можно выбрать вторую фотографию.' },
  ] },
  { id: 'kovrik', title: 'Коврик для мыши', options: [
    { label: '20 × 24 см', product: 'mousepad', image: 'mousepad', alt: 'Коврик для мыши с панорамой балтийского побережья', copy: 'Коврик для мыши 20 × 24 см превращает снимок из отпуска в подарок для рабочего стола. На поверхность можно перенести пейзаж, иллюстрацию или логотип.' },
  ] },
  { id: 'vympel', title: 'Вымпел', options: [
    { label: 'Золотой шнур', product: 'pennant', variant: 'gold', image: 'pennant-gold', alt: 'Белый вымпел с золотой отделкой и рисунком летящего сокола', copy: 'Вымпел с золотой кистью подойдёт для награждения команды. На белом поле разместим эмблему клуба, название турнира или дату встречи.' },
    { label: 'Трёхцветный шнур', product: 'pennant', variant: 'tricolor', image: 'pennant-tricolor', alt: 'Вымпел с трёхцветным шнуром и алыми парусами на синих волнах', copy: 'Трёхцветный шнур обрамляет рисунок по краю вымпела. Для памятного сувенира можно взять иллюстрацию регаты или символику соревнований.' },
    { label: 'Синий шнур', product: 'pennant', variant: 'blue', image: 'pennant-blue', alt: 'Вымпел с синей кистью и эмблемой снежного барса', copy: 'На вымпеле с синим шнуром хорошо читается контрастная эмблема. Пришлите талисман команды или логотип секции для печати на белом поле.' },
  ] },
  { id: 'kamni', title: 'Фотокамень', options: [
    { label: 'Квадрат, 20 × 20 см', product: 'stone', variant: 'square-200x200', image: 'stone-square', alt: 'Квадратный сланцевый фотокамень с портретом рыжего кота', copy: 'Квадратный фотокамень 20 × 20 см подойдёт для портрета человека или питомца. Фотографию печатаем на лицевой стороне натурального сланца, по краям виден рельеф камня.' },
    { label: 'Полукруг, 20 × 20 см', product: 'stone', variant: 'semicircle-200x200', image: 'stone-arch', alt: 'Фотокамень с округлым верхом и изображением маяка на закате', copy: 'У полукруглого фотокамня 20 × 20 см закруглён верх. Выбирайте кадр с запасом неба или фона над главным объектом, чтобы он целиком поместился в арку.' },
    { label: 'Прямоугольник, 20 × 30 см', product: 'stone', variant: 'rect-200x300', image: 'stone-rectangle', alt: 'Прямоугольный сланцевый фотокамень с горным озером и лодкой', copy: 'Прямоугольный фотокамень 20 × 30 см вмещает горизонтальный семейный снимок или панораму. Тёмная кромка сланца обрамляет фотографию по периметру.' },
  ] },
  { id: 'shary', title: 'Ёлочный шар', options: [
    { label: 'Два фото, Ø70 мм', product: 'ball', image: 'ornaments-paper', alt: 'Прозрачный ёлочный шар с семейным фото и красной лентой', copy: 'В прозрачном шаре Ø70 мм фотографию видно с двух сторон. Пришлите два разных кадра или выберите снимок для лицевой стороны и поздравление для оборота.' },
    { label: 'Цветной, Ø80 мм', product: 'ball-metal', variant: 'red', image: 'ornaments-metal', alt: 'Пять цветных шаров с портретами на круглых вставках', copy: 'На цветном шаре Ø80 мм портрет печатаем на круглом алюминиевом диске Ø50 мм. Можно выбрать красный, голубой, зелёный, золотой или серебряный корпус.' },
    { label: 'С мишурой, Ø80 мм', product: 'ball-metal', variant: 'tinsel-gold', image: 'ornaments-tinsel', alt: 'Два прозрачных фотошара с золотой и серебряной мишурой', copy: 'В прозрачном шаре Ø80 мм за круглой фотовставкой видна мишура. Для печати подойдёт крупный портрет, а наполнение можно выбрать золотое или серебряное.' },
  ] },
  { id: 'zerkaltse', title: 'Карманное зеркальце', options: [
    { label: 'Ø70 мм', product: 'mirror', image: 'mirror', alt: 'Круглое металлическое зеркальце с цветочным принтом на крышке', copy: 'На крышке карманного зеркальца Ø70 мм можно напечатать цветы, инициалы или фотографию. Круглый рисунок переносим на алюминиевую вставку металлического корпуса.' },
  ] },
  { id: 'magnity', title: 'Акриловые магниты с фото', options: [
    { label: 'Квадрат или панорама', product: 'photo-magnet', image: 'magnets', alt: 'Квадратный и вытянутый акриловые магниты с зимними пейзажами', copy: 'Для портрета подойдёт квадратный фотомагнит 105 × 105 мм, для панорамы — прямоугольный 133 × 60 мм. Напечатаем снимок и поместим его под прозрачную акриловую крышку.' },
  ] },
  { id: 'breloki', title: 'Брелок с фото', options: [
    { label: '40 × 56 мм', product: 'keychain-acrylic', image: 'keychain', alt: 'Прозрачный брелок с портретом собаки и металлическим кольцом', copy: 'Акриловый брелок 40 × 56 мм вмещает два изображения. На одну сторону можно поставить портрет питомца, на другую — его имя или короткую надпись.' },
  ] },
  { id: 'noski', title: 'Носки с фото или логотипом', options: [
    { label: 'Пара', product: 'printed-socks', image: 'socks', alt: 'Пара белых носков с принтом в виде пингвина у резинки', copy: 'Небольшой рисунок печатаем сверху, у резинки каждого носка. Для персонального подарка подойдёт портрет питомца, для команды — логотип. Цена указана за пару.' },
  ] },
];

export function giftOption(product: string, variant?: string) {
  const options = giftCards.find(card => card.options.some(option => option.product === product))?.options;
  if (!options) return;
  if (product === 'ball-metal' && variant?.startsWith('tinsel-')) return options.find(option => option.variant === 'tinsel-gold');
  return options.find(option => option.product === product && option.variant === variant)
    ?? options.find(option => option.product === product);
}
