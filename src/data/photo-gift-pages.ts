import { giftImage, giftOffer, giftOption, type GiftCard } from './photo-gifts';
import { portfolio, portfolioWorkId } from './portfolio';
import portfolioSizes from './portfolio-images.json';
import { priceCalcUrl } from '@/lib/price-links';
import type { Faq } from './types';

interface GiftPage {
  slug: string;
  cardId: string;
  name: string;
  description: string;
  lead: string;
  advice: string;
  work?: string;
  faq: Faq[];
}

export const giftPages: GiftPage[] = [
  {
    slug: 'podushki',
    cardId: 'podushka',
    name: 'Подушки с фото',
    description: 'Печать на подушках 40 × 40 см в Калининграде. Белая наволочка из габардина, фото с одной или двух сторон. Рассчитайте цену от одной штуки.',
    lead: 'Напечатаем портрет, рисунок или коллаж на белой подушке 40 × 40 см. Можно оформить обе стороны наволочки.',
    advice: 'Для квадратной наволочки подойдёт кадр, где лицо или рисунок оставляют немного свободного места по краям. Если печать будет с двух сторон, подпишите, какой файл нужен для лица, а какой для оборота.',
    work: 'grandma-pillow-and-mug.webp',
    faq: [
      { q: 'Можно напечатать разные фото с двух сторон?', a: 'Да. Для лицевой стороны и оборота можно выбрать разные снимки или добавить надпись.' },
      { q: 'Наволочка снимается?', a: 'Да, белая габардиновая наволочка застёгивается на молнию. Внутри подушки синтепон.' },
    ],
  },
  {
    slug: 'elochnye-shary',
    cardId: 'shary',
    name: 'Ёлочные шары с фото',
    description: 'Ёлочные шары с фотографией в Калининграде от одной штуки. Прозрачные шары Ø70 мм с двусторонней вставкой и шары Ø80 мм с алюминиевым диском.',
    lead: 'Выберите прозрачный шар с двумя изображениями или шар с круглой фотовставкой. Можно заказать один шар с семейным снимком или комплект с разными фото.',
    advice: 'Для круглой вставки лучше взять кадр с запасом фона вокруг лица. Для шара Ø70 мм пришлите два снимка или укажите, какую надпись поместить на обороте.',
    work: 'portfolio-6.webp',
    faq: [
      { q: 'Чем отличаются шары Ø70 и Ø80 мм?', a: 'У прозрачного шара Ø70 мм двусторонняя полиграфическая вставка. В шаре Ø80 мм фотографию печатаем на круглом алюминиевом диске Ø50 мм.' },
      { q: 'Какие есть шары с мишурой?', a: 'У прозрачного шара Ø80 мм можно выбрать золотую или серебряную мишуру за фотовставкой.' },
    ],
  },
  {
    slug: 'pazly',
    cardId: 'pazly',
    name: 'Пазлы с фото',
    description: 'Фотопазлы на заказ в Калининграде от одной штуки. Прямоугольные пазлы А5, А4 и А3 и пазл в форме сердца. Цены для каждого формата.',
    lead: 'Напечатаем ваш снимок на прямоугольном пазле А5, А4 или А3 или на пазле в форме сердца.',
    advice: 'Для А5 выберите портрет крупным планом. Семейный снимок или пейзаж с деталями лучше разместить на большем формате. Для пазла-сердца оставьте вокруг лиц свободный фон.',
    faq: [
      { q: 'Какой файл прислать для большого пазла?', a: 'Приложите исходную фотографию в полном размере. Перед печатью согласуем, какая часть снимка попадёт в формат А3.' },
      { q: 'Можно заказать один пазл в форме сердца?', a: 'Да, пазл в форме сердца можно заказать от одной штуки.' },
    ],
  },
  {
    slug: 'magnity',
    cardId: 'magnity',
    name: 'Магниты с фото',
    description: 'Акриловые фотомагниты от одной штуки в Калининграде. Квадрат 105 × 105 мм и панорама 133 × 60 мм, фотография под прозрачной крышкой.',
    lead: 'Напечатаем фото и поместим его под прозрачную акриловую крышку. Для портрета есть квадратный магнит, для пейзажа — панорамный.',
    advice: 'Для панорамного магнита выберите горизонтальный кадр. Если важные детали стоят близко к краю, приложите снимок целиком, чтобы можно было согласовать обрезку.',
    work: 'portfolio-29.webp',
    faq: [
      { q: 'Какие размеры есть у акриловых фотомагнитов?', a: 'Квадратный магнит — 105 × 105 мм, прямоугольный панорамный — 133 × 60 мм.' },
      { q: 'Можно напечатать один магнит?', a: 'Да, оба формата акриловых фотомагнитов можно заказать от одной штуки.' },
    ],
  },
  {
    slug: 'breloki',
    cardId: 'breloki',
    name: 'Брелоки с фото',
    description: 'Акриловые брелоки с фото на заказ в Калининграде от одной штуки. Размер 40 × 56 мм, два изображения под прозрачным корпусом.',
    lead: 'В прозрачный акриловый брелок 40 × 56 мм поместим два изображения. На обороте можно добавить имя или короткую надпись.',
    advice: 'На маленьком формате лучше читается один портрет крупным планом. Приложите оригинал снимка и укажите, что разместить на второй стороне.',
    work: 'portfolio-24.webp',
    faq: [
      { q: 'Можно сделать разные изображения на лицевой стороне и обороте?', a: 'Да. Например, на одной стороне будет фото питомца, а на другой — его имя.' },
      { q: 'Можно заказать один брелок?', a: 'Да, акриловый брелок с фото можно заказать от одной штуки.' },
    ],
  },
  {
    slug: 'vympely',
    cardId: 'vympel',
    name: 'Вымпелы с печатью',
    description: 'Вымпелы с логотипом, эмблемой или фотографией в Калининграде от одной штуки. Сублимационная печать, золотой, трёхцветный и синий шнур.',
    lead: 'Напечатаем на вымпеле эмблему команды, логотип, рисунок или фотографию. Есть золотой, трёхцветный и синий шнур.',
    advice: 'Пришлите исходный файл эмблемы и текст, если нужны название турнира или дата. Согласуем макет с учётом места под шнур и форму вымпела.',
    work: 'baltic-fleet-pennants.webp',
    faq: [
      { q: 'Какие цвета шнура можно выбрать?', a: 'Золотой, трёхцветный или синий. В калькуляторе можно выбрать нужный вариант перед добавлением в смету.' },
      { q: 'Можно заказать один вымпел с эмблемой?', a: 'Да, печатаем от одного вымпела. Приложите эмблему или рисунок для согласования макета.' },
    ],
  },
];

export const giftPagePath = (page: GiftPage) => '/' + page.slug;

const catalogSizes: Record<string, [number, number]> = {
  cushion: [900, 600],
  'ornaments-paper': [960, 640],
  'ornaments-metal': [762, 508],
  'pennant-gold': [512, 1024],
  'pennant-tricolor': [512, 1024],
  'pennant-blue': [512, 1024],
};

interface GiftPagePhoto {
  src: string;
  alt: string;
  width: number;
  height: number;
  caption: string;
  href?: string;
}

export function giftPagePhotos(page: GiftPage, card: GiftCard): { cover: GiftPagePhoto; photos: GiftPagePhoto[] } {
  const catalog = Array.from(new Map(card.options.map(option => {
    const [width, height] = catalogSizes[option.image] ?? [768, 512];
    return [option.image, { src: giftImage(option.image), alt: option.alt, width, height, caption: option.label }];
  })).values());
  const file = page.work;
  const work = file && portfolio.find(item => item.src === '/portfolio/' + file);
  if (!work) {
    const [cover, ...photos] = catalog;
    return { cover: { ...cover, caption: 'Пример оформления' }, photos };
  }
  const sizes: Record<string, number[]> = portfolioSizes;
  const [width, height] = sizes[work.src.slice('/portfolio/'.length)];
  const example = {
    src: work.src, alt: work.alt ?? work.title, width, height,
    caption: work.title, href: '/portfolio#' + portfolioWorkId(work.src),
  };
  if (page.cardId === 'magnity') {
    return { cover: { ...catalog[0], caption: 'Пример оформления' }, photos: [example] };
  }
  return {
    cover: example,
    photos: catalog.map(photo => ({ ...photo, caption: catalog.length === 1 ? 'Пример оформления' : photo.caption })),
  };
}

export function giftPageOffers(card: GiftCard) {
  return card.options.map(option => {
    const { product, selection, price } = giftOffer(option);
    const variants = product.options?.find(group => group.id === 'variant')?.choices
      .filter(choice => giftOption(product.id, choice.id) === option);
    const row = (label: string, options: typeof selection.options, amount: number) => ({
      label, price: amount, href: priceCalcUrl('/fotopodarki#calc', 'gifts', product.id, options, selection.qty),
    });
    const rows = variants?.length
      ? variants.map(choice => {
        const options = { ...selection.options, variant: choice.id };
        return row(variants.length === 1 ? option.label : choice.label, options, product.quote({ ...selection, options }).unit);
      })
      : [row(product.id === 'pillow' ? 'Печать с одной стороны' : option.label, selection.options, price)];
    if (product.id === 'pillow') {
      const options = { ...selection.options, extras: ['second-side'] };
      rows.push(row('Печать с двух сторон', options, product.quote({ ...selection, options }).unit));
    }
    return { rows, heading: rows.length > 1 ? option.label : undefined };
  });
}
