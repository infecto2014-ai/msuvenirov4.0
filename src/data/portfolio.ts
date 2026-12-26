import type { PortfolioItem } from './types';
import refreshed from './portfolio-sources.json';

// Supplied originals replace matching old URLs; other existing photographs stay available.
export const portfolio: PortfolioItem[] = [
  ...refreshed,
  {"src":"/portfolio/portfolio-12.webp","title":"Фанатский мерч Stray Kids","tech":"DTF-печать","tags":["futbolki","fandom"],"alt":"Футболки, кружки, брелоки и стикеры с участниками Stray Kids на тёмном фоне."},
  {"src":"/portfolio/portfolio-21.webp","title":"Футболка с фотоколлажем на заказ","tech":"DTF-печать","tags":["futbolki","podarki"],"alt":"Чёрная футболка с семейным фотоколлажем и повторяющейся надписью VLADIMIROVICH."},
  {"src":"/portfolio/portfolio-22.webp","title":"Футболка с детскими фотографиями","tech":"DTF-печать","tags":["futbolki","podarki"],"alt":"Две детские фотографии в светлых рамках напечатаны на чёрной футболке.","example":{"caption":"Два детских снимка напечатали на чёрной футболке. Светлые рамки отделяют фотографии от тёмной ткани.","href":"/pechat-na-futbolkah#tshirt-calc","label":"Рассчитать печать на футболках"}},
  {"src":"/portfolio/portfolio-16.webp","title":"Наградная медаль на заказ","tech":"УФ-печать","tags":["sport","podarki"],"alt":"Золотистая медаль с поздравительной надписью на ленте в цветах российского флага."},
  {"src":"/portfolio/kpop-tshirt.webp","title":"K-pop футболка с авторским дизайном","tech":"DTF-печать","tags":["futbolki","fandom"],"alt":"Чёрная футболка с портретом музыканта и надписью на русском языке."},
  {"src":"/portfolio/sport-jersey.webp","title":"Брендирование спортивной формы","tech":"DTF-печать","tags":["sport","korporativ"],"alt":"Жёлтая спортивная футболка с номером 86, чёрным орлом и российским флагом.","example":{"caption":"На жёлтой спортивной футболке объединили номер 86, чёрного орла и российский флаг.","href":"/pechat-na-sportivnoy-forme#g-calc-title","label":"Рассчитать печать на спортивной форме"}},
  {"src":"/portfolio/corporate-polo.webp","title":"Корпоративное поло для ресторана","tech":"DTF-печать","tags":["korporativ"],"alt":"Тёмно-синее поло с логотипом пиццерии «Папаша Беппе» на спине.","example":{"caption":"Логотип пиццерии разместили на спине тёмно-синего поло.","href":"/pechat-na-polo#g-calc-title","label":"Рассчитать печать на поло"}},
  {"src":"/portfolio/wedding-tshirts.webp","title":"Парные свадебные футболки","tech":"DTF-печать","tags":["futbolki","svadba","podarki"],"alt":"Чёрная и белая парные футболки с надписью о свадьбе и датой 4.02.26."},
  {"src":"/portfolio/branded-caps.webp","title":"Брендированные кепки для бизнеса","tech":"DTF-печать","tags":["kepki","korporativ"],"alt":"Чёрные кепки с жёлтой нашивкой и надписью Shaurmeals на передней панели.","example":{"caption":"Жёлтый логотип расположен на передней панели чёрных кепок.","href":"/pechat-na-kepkah#g-calc-title","label":"Рассчитать печать на кепках"}},
  {"src":"/portfolio/shopper-bags.webp","title":"Дизайнерские шопперы с авторским принтом","tech":"DTF-печать","tags":["shoppery"],"alt":"Два чёрных шоппера с яркими иллюстрациями медведя и персонажа в космическом шлеме.","example":{"caption":"Для двух чёрных сумок выбрали разные рисунки. На одной напечатали медведя, на другой — персонажа в космическом шлеме.","href":"/pechat-na-shopperah#g-calc-title","label":"Рассчитать печать на шопперах"}},
  {"src":"/portfolio/dtf-bestdad.webp","title":"Футболка «Best Dad» с семейным фотоколлажем","tech":"DTF-печать","tags":["futbolki","podarki"],"alt":"Чёрная футболка с семейным фотоколлажем и надписью Best Dad на спине.","example":{"caption":"Семейные снимки собрали в один коллаж и напечатали на спине чёрной футболки вместе с надписью Best Dad.","href":"/pechat-na-futbolkah#tshirt-calc","label":"Рассчитать печать на футболках"}},
  {"src":"/portfolio/sublimation-anime.webp","title":"Футболки с аниме-принтами на всю поверхность","tech":"Сублимация","tags":["futbolki","fandom"],"alt":"Светлые футболки с крупными цветными аниме-иллюстрациями на всей поверхности."},
];

export function portfolioWorkId(src: string) {
  return `work-${src.replace(/^\/portfolio\//, '').replace(/\.webp$/, '')}`;
}

export function portfolioCaption(work: PortfolioItem) {
  return [work.tech, work.caption ?? work.example?.caption].filter(Boolean).join(' · ');
}

export const corporatePortfolioWorks = [
  'corporate-polo',
  'branded-caps',
  'portfolio-7',
  'v-pole-mug-batch',
  'doma-u-sada-name-badges',
].map((id) => portfolio.find((work) => work.src === `/portfolio/${id}.webp`))
  .filter((work): work is PortfolioItem => work !== undefined);

export const portfolioCalculators = {
  futbolki: { href: '/pechat-na-futbolkah#tshirt-calc', filter: 'Футболки', label: 'Рассчитать печать на футболках' },
  kruzhki: { href: '/pechat-na-kruzhkah#calc', filter: 'Кружки', label: 'Рассчитать печать на кружках' },
  polo: { href: '/pechat-na-polo#g-calc-title', filter: 'Поло', label: 'Рассчитать печать на поло' },
  shoppery: { href: '/pechat-na-shopperah#g-calc-title', filter: 'Шопперы', label: 'Рассчитать печать на шопперах' },
  kepki: { href: '/pechat-na-kepkah#g-calc-title', filter: 'Кепки', label: 'Рассчитать печать на кепках' },
  sport: { href: '/pechat-na-sportivnoy-forme#g-calc-title', filter: 'Спортивная форма', label: 'Рассчитать печать на спортивной форме' },
  hudi: { href: '/pechat-na-hudi#g-calc-title', filter: 'Худи', label: 'Рассчитать печать на худи' },
  workwear: { href: '/pechat-na-specodezhde#g-calc-title', filter: 'Спецодежда', label: 'Рассчитать печать на спецодежде' },
  stickers: { href: '/nakleyki#calc', filter: 'Наклейки', label: 'Рассчитать тираж наклеек' },
  calendars: { href: '/kalendari#calc', filter: 'Календари', label: 'Рассчитать тираж календарей' },
  notebooks: { href: '/bloknoty#paper-calc-title', filter: 'Блокноты', label: 'Рассчитать тираж блокнотов' },
  pennants: { href: '/fotopodarki?calc=gifts:pennant#calc', filter: 'Вымпелы', label: 'Рассчитать вымпел' },
  ornaments: { href: '/fotopodarki?calc=gifts:ball#calc', filter: 'Ёлочные шары', label: 'Рассчитать ёлочный шар' },
  pillows: { href: '/fotopodarki?calc=gifts:pillow#calc', filter: 'Подушки', label: 'Рассчитать подушку с печатью' },
};

const garmentAndMugTags = ['futbolki', 'kruzhki', 'shoppery', 'kepki', 'hudi'] as const;
const calculatorByWork: Record<string, keyof typeof portfolioCalculators> = {
  'work-asc-workwear-pocket': 'workwear',
  'work-asc-logo-closeup': 'workwear',
  'work-nf-motors-workwear': 'workwear',
  'work-blue-logo-sticker': 'stickers',
  'work-mug-and-heart-sticker-sets': 'stickers',
  'work-kaliningrad-kran-calendar': 'calendars',
  'work-full-works-notebooks': 'notebooks',
  'work-baltic-fleet-pennants': 'pennants',
  'work-portfolio-6': 'ornaments',
  'work-alfa-bank-pillows': 'pillows',
};
const worksWithoutCalculator = new Set([
  'work-portfolio-12', // Mixed merchandise, with no single product to price.
  'work-grandma-pillow-and-mug',
  'work-sublimation-anime', // The T-shirt calculator prices individual print placements.
]);

export function portfolioCalculator(work: PortfolioItem) {
  if (work.example) return work.example;
  const id = portfolioWorkId(work.src);
  if (worksWithoutCalculator.has(id)) return;
  const explicit = calculatorByWork[id];
  if (explicit) return portfolioCalculators[explicit];
  const matchingProducts = garmentAndMugTags.filter(tag => work.tags.includes(tag));
  if (matchingProducts.length === 1) return portfolioCalculators[matchingProducts[0]];
}
