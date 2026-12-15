import { extraPrintFactor, findProduct, OWN_PRINT_SURCHARGE_PERCENT, rub } from '../pricing';
import { presetPrice } from './select';
import type { GarmentPage, GarmentPreset } from './types';

const slug = '/pechat-na-svoey-odezhde';
const category = 'textile';
const product = 'own-item';
const max = findProduct(category, product)!.qty.max;
const discount = Math.round((1 - extraPrintFactor[1]) * 100);
const presets: GarmentPreset[] = [
  {
    title: 'Надпись на свитшоте', note: 'Один принт А6 на груди. Вы приносите свитшот.',
    product, qty: 1, options: { print1: 'a6' },
  },
  {
    title: 'Рисунок на спине', note: 'Один принт А4 на вашем лонгсливе.',
    product, qty: 1, options: { print1: 'a4' }, printZones: ['back'],
  },
  {
    title: 'Парные худи', note: 'На каждом худи по два принта. Маленький А6 на груди и большой А4 на спине.',
    product, qty: 2, options: { print1: 'a6', print2: 'a4' }, printZones: ['front', 'back'],
  },
  {
    title: 'Логотип для команды', note: 'По одному логотипу А6 на груди на каждой из пяти вещей.',
    product, qty: 5, options: { print1: 'a6' },
  },
];
const first = rub(presetPrice(presets[0], category).total);

export const ownClothing: GarmentPage = {
  slug, title: 'Печать на вашей вещи в Калининграде — цены на нанесение',
  description: 'DTF-печать на вашей футболке, худи, свитшоте или лонгсливе в Калининграде. Рассчитайте стоимость нанесения от одной вещи и пришлите фото одежды для проверки.',
  h1: 'Печать на вашей вещи в Калининграде', accent: 'от одной вещи',
  crumbs: [
    { href: '/', label: 'Главная' },
    { href: '/pechat-na-odezhde', label: 'Печать на одежде' },
    { href: slug, label: 'На вашей вещи' },
  ],
  serviceName: 'Печать на вашей вещи',
  hero: { priceLabel: 'DTF-печать' },
  calc: {
    category, tiles: [{ id: 'own', product, label: 'Своя одежда', own: true }],
    lead: `Один принт А6 на одной вашей вещи стоит ${first}. Выберите тираж, место и размер рисунка. Надбавка ${OWN_PRINT_SURCHARGE_PERCENT}% за печать на вашем текстиле уже в расчёте.`,
  },
  presets,
  specs: {
    title: 'Что прислать перед визитом', sub: 'Проверим, как разместить рисунок', items: [
      { label: 'Одежда', value: 'Фото вещи целиком и крупный план места печати. Если есть ярлык с составом ткани, сфотографируйте и его.' },
      { label: 'Макет', value: 'Исходный рисунок в хорошем качестве, логотип в векторе или текст надписи.' },
      { label: 'Заказ', value: 'Количество вещей, размер рисунка и дата, к которой нужен заказ.' },
    ],
  },
  extra: [{
    id: 'kinds', title: 'Как выбрать изделие', icon: 'shirt', sub: 'Печать на вашем текстиле',
    cards: [
      { title: 'Свитшоты и лонгсливы', text: 'Рассчитайте нанесение выше. Для рисунка на рукаве сверим ширину ткани в месте печати.' },
      { title: 'Футболки', href: '/pechat-na-futbolkah?calc=textile%3Atshirt-unisex&blank=own&print1=a6&qty=1#tshirt-calc', text: 'В калькуляторе футболок можно выбрать левое или правое плечо. На плечах печатаем в формате А6.' },
      { title: 'Худи', href: '/pechat-na-hudi?calc=textile%3Ahoodie&blank=own&print1=a6&qty=1#calc', text: 'В калькуляторе худи можно выбрать капюшон и каждый рукав отдельно.' },
      { title: 'Шопперы', href: '/pechat-na-shopperah?calc=textile%3Ashopper&blank=own&print1=a4&qty=1#calc', text: 'В калькуляторе шопперов выберите одну или обе стороны сумки.' },
    ],
  }],
  worksTag: 'futbolki',
  works: ['/portfolio/landscape-tshirt-batch.webp', '/portfolio/constructivism-hoodie.webp', '/portfolio/shopper-bags.webp'],
  reviewWords: ['своей футболке', 'своей одежде', 'на своей вещи'],
  faqSlug: slug,
  faq: [
    { q: 'Можно принести одну вещь?', a: 'Да. Пришлите фотографию вещи и макет до поездки. Мы проверим, подходит ли участок для печати, и согласуем время.' },
    { q: 'На какой ткани можно печатать?', a: 'Для DTF подходят хлопок, смесовые ткани и синтетика. Возможность печати на конкретной вещи уточним по ткани и крою. Если по фото есть сомнения, посмотрим вещь в мастерской.' },
    { q: 'Как считается второй принт?', a: `Самый дорогой принт оплачивается полностью, на каждый дополнительный на той же вещи действует скидка ${discount}%. Надбавка за ваш текстиль учтена в цене каждого нанесения.` },
    { q: 'Что делать, если есть только идея?', a: 'Напишите в заявке, какой текст или рисунок нужен и где его разместить. Стоимость сложного макета обсудим до начала работы.' },
  ],
  prices: {
    title: 'Сколько стоит', accent: 'нанесение', lead: 'В таблице указана цена одного принта. Саму вещь вы приносите с собой.',
    products: [{ id: product, title: 'Печать на вашей вещи' }],
    rules: [
      { icon: 'layers', text: `Самый дорогой принт оплачивается полностью, остальные на этой же вещи — со скидкой ${discount}%.` },
      { icon: 'building', text: `Свыше ${max} вещей рассчитаем индивидуально.` },
    ],
  },
  heads: { details: 'о печати на вашей вещи', worksLead: 'Примеры работ' },
};
