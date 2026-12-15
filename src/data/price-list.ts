import {
  categories, COLOR_MIN, defaultSelection, extraPrintFactor, OWN_PRINT_NOTE,
  rub, STICKER_RATE_UNIT, shopperAvailability, type PriceTable, type Product,
} from './pricing';
import { giftCards } from './photo-gifts';

const products = new Map(categories.flatMap(c => c.products.map(p => [p.id, p] as const)));

export interface Rate extends PriceTable {
  productIds: string[];
  title: string;
  unit: string;
  max: number;
  runs?: number[];
}

function product(id: string): Product {
  const item = products.get(id);
  if (!item?.table) throw new Error('Нет таблицы цен для ' + id);
  return item;
}

function rate(id: string, unit = 'За штуку', title = product(id).name): Rate {
  const p = product(id);
  const table = p.table!;
  const note = table.note ?? (p.qty.individualAbove ? 'Свыше ' + p.qty.max + ' шт. — индивидуальный расчёт.' : undefined);
  const runs = id === 'cal-pocket' ? p.qty.presets : undefined;
  return { ...table, productIds: [id], title, unit, max: p.qty.max, note, runs };
}

// Use the calculator's breakpoints, rounding and print ranking even for the static HTML.
function garment(id: string, title: string, mode: 'ready' | 'own' | 'extra' | 'own-extra' = 'ready'): Rate {
  const p = product(id);
  const selection = defaultSelection(p);
  const own = mode.startsWith('own');
  const extra = mode.endsWith('extra');
  const formats = p.options!.find(o => o.id === 'print1')!.choices;
  const rows = formats.map(format => {
    const options = { ...selection.options, print1: format.id,
      ...(own && { blank: 'own' }), ...(extra && { print2: format.id }) };
    const steps = p.ladder!({ ...selection, options });
    const cells = steps.map(({ from: qty }) => {
      const q = p.quote({ ...selection, options, qty });
      if (q.error) throw new Error(q.error);
      if (extra) return '+' + rub(q.breakdown.find(line => line.printIndex === 1)!.amount);
      return (q.from ? 'от ' : '') + rub(q.unit);
    });
    return { label: [format.label, format.hint].filter(Boolean).join(' · '), cells };
  });
  return { ...rate(id, 'Формат принта', title), rows, note: id.endsWith('-sub') || id === 'sub-print' ? p.table?.note : undefined };
}

interface Service {
  id: string;
  name: string;
  href?: string;
  main: Rate[];
  more?: Rate[];
  details?: string;
  note?: string;
  tags?: string;
  moreNote?: string;
}

const discount = Math.round((1 - extraPrintFactor[1]) * 100);
export const discountNote = 'Самый дорогой DTF-принт оплачивается полностью, остальные на той же вещи — со скидкой ' + discount + '%.';
const ownNote = OWN_PRINT_NOTE + ' ' + discountNote;

function apparel(id: string, name: string, href: string, key: keyof typeof COLOR_MIN, model: string): Service {
  const sku = key === 'tshirt' ? 'tshirt-unisex' : key;
  const more = [
    garment(sku, 'На вашей вещи · одно нанесение', 'own'),
    garment(sku, 'Дополнительный принт на нашей вещи', 'extra'),
    garment(sku, 'Дополнительный принт на вашей вещи', 'own-extra'),
    rate(sku, 'За штуку', 'Изделие и печать отдельно'),
  ];
  if (key === 'tshirt') more.push(garment('tshirt-kids', 'Детская футболка с принтом'), garment('oversize', 'Оверсайз с принтом · наличие уточняйте'));
  const colors = key === 'shopper' ? shopperAvailability : 'Белые и чёрные — от 1 шт., цветные — от ' + COLOR_MIN[key] + ' шт.';
  return {
    id, name, href, main: [garment(sku, model + ' с одним принтом DTF')], more,
    details: key === 'tshirt' ? 'Детские, оверсайз, своя футболка и дополнительные принты' : 'Своя вещь, дополнительные принты и состав цены',
    note: colors + ' Больше ' + product(sku).qty.max + ' шт. — по запросу.',
    moreNote: ownNote,
    tags: {
      tshirt: 'футболках футболке футболку футболок', hoodie: 'толстовка с капюшоном толстовки с капюшоном', polo: 'рубашка поло рубашки поло',
      cap: 'кепки кепка кепке кепках бейсболках', shopper: 'сумки сумка сумках шопперах шоппере',
    }[key],
  };
}

function gift(id: string, name: string): Service {
  const card = giftCards.find(item => item.id === id)!;
  const ids = [...new Set(card.options.map(option => option.product))];
  const main = ids.map(sku => rate(sku, sku === 'printed-socks' ? 'За пару' : 'За штуку'));
  if (id === 'pazly') {
    const rows = main.flatMap(table => table.rows);
    return { id, name, href: '/fotopodarki#' + id, tags: 'фотоподарки', main: [{ ...main[0], productIds: ids, rows, title: 'Пазл с вашим фото' }] };
  }
  return { id, name, href: '/fotopodarki#' + id, main, tags: 'фотоподарки' };
}

const leaflets = rate('flyers', 'За лист');
function leafletTable(standard: boolean): Rate {
  const rows = leaflets.rows.filter(row => row.label.startsWith('А4,') === standard);
  const used = leaflets.columns.map((_, i) => rows.some(row => row.cells[i] !== '—'));
  const select = (values: string[]) => values.filter((_, i) => used[i]);
  return {
    ...leaflets, title: standard ? 'Листовки А4' : 'Другие форматы',
    columns: select(leaflets.columns), rows: rows.map(row => ({ ...row, cells: select(row.cells) })),
  };
}

const own = garment('own-item', 'Одно нанесение на вашу вещь', 'own');
const ownExtra = garment('own-item', 'Каждый дополнительный принт', 'own-extra');
const shirtSub = garment('tshirt-sub', 'Футболка мастерской с одним принтом');

export const sections: { name: string; items: Service[] }[] = [
  { name: 'Одежда и текстиль', items: [
    apparel('futbolki', 'Футболки', '/pechat-na-futbolkah#tshirt-calc', 'tshirt', 'Футболка унисекс'),
    apparel('hudi', 'Худи', '/pechat-na-hudi#g-calc-title', 'hoodie', 'Худи'),
    apparel('polo', 'Поло', '/pechat-na-polo#g-calc-title', 'polo', 'Поло'),
    apparel('shoppery', 'Шопперы', '/pechat-na-shopperah#g-calc-title', 'shopper', 'Хлопковый шоппер'),
    apparel('kepki', 'Бейсболки', '/pechat-na-kepkah#g-calc-title', 'cap', 'Бейсболка'),
    { id: 'svoi', name: 'Печать на своей одежде', href: '/pechat-na-odezhde#own-title', main: [own, ownExtra], note: ownNote, tags: 'текстиль заказчика своя вещь DTF футболка худи шоппер толстовка' },
    { id: 'specodezhda', name: 'Спецодежда', href: '/pechat-na-specodezhde#g-calc-title', main: [own], more: [ownExtra], note: ownNote },
    { id: 'forma', name: 'Спортивная форма', href: '/pechat-na-sportivnoy-forme#g-calc-title', main: [own], more: [ownExtra, shirtSub],
      note: 'Фамилия и номер на спине считаются одним принтом. ' + ownNote },
    { id: 'fartuki', name: 'Фартуки', main: [garment('apron', 'Фартук мастерской с принтом')], note: 'Наличие и итоговую стоимость уточните в мастерской. Свыше ' + product('apron').qty.max + ' шт. — по запросу.' },
    { id: 'sublimaciya', name: 'Сублимация', href: '/sublimacionnaya-pechat#g-calc-title',
      main: [garment('sub-print', 'Одно нанесение на вашу светлую синтетику', 'own')],
      more: [shirtSub, garment('shopper-sub', 'Шоппер мастерской с одним принтом'), rate('tshirt-sub'), rate('shopper-sub')],
      details: 'Футболки и шопперы мастерской, печать второй стороны', note: OWN_PRINT_NOTE },
    { id: 'dtf', name: 'DTF и сублимация листами', tags: 'листы термотрансфер трансферы', href: '/dtf-pechat#g-calc-title',
      main: [rate('dtf-sheet', 'За лист'), rate('sub-sheet', 'За лист')], note: 'Без переноса на ткань. Поле DTF — 28 × 38 см.' },
  ] },
  { name: 'Сувениры и подарки', items: [
    { id: 'kruzhki', name: 'Кружки', tags: 'кружках кружке кружку кружек фотокружка фото логотип надпись рисунок', href: '/pechat-na-kruzhkah#calc-title', main: [rate('mug', 'За штуку', 'Кружка 330 мл с печатью')],
      more: [rate('mug-big'), rate('coffee-set'), rate('beer-mug')], details: 'Кружки 425 и 600 мл, кофейный набор' },
    { id: 'znachki', name: 'Значки', href: '/znachki#calc-title', main: [rate('badge-roll')], more: [rate('badge-pin')], details: 'Значки на цанге' },
    { ...gift('breloki', 'Брелоки'), more: [rate('keychain-metal')], details: 'Металлические брелоки' },
    { ...gift('magnity', 'Магниты'), more: [rate('magnet-vinyl'), rate('magnet-acrylic')], details: 'Виниловые и акриловые магниты оптом' },
    gift('pazly', 'Фотопазлы'), gift('podushka', 'Подушки с фото'), gift('kamni', 'Фотокамни'),
    { ...gift('shary', 'Ёлочные шары'), href: '/novogodnie-podarki#gifts', tags: 'новогодние подарки фотоподарки' },
    gift('kovrik', 'Коврики для мыши'), gift('vympel', 'Вымпелы'), { ...gift('zerkaltse', 'Зеркальца'), tags: 'фотоподарки зеркало' },
    { ...gift('noski', 'Носки с принтом'), tags: 'фотоподарки носок носках' },
  ] },
  { name: 'Полиграфия и наклейки', items: [
    { id: 'nakleyki', name: 'Стикеры и наклейки', tags: 'наклейка наклеек стикеров объемные 3d', href: '/nakleyki#calc-title', main: [rate('sticker-3d', 'За ' + STICKER_RATE_UNIT), rate('vinyl-sticker', 'За ' + STICKER_RATE_UNIT)],
      more: [rate('sticker-pack', 'За набор'), rate('sticker-set', 'За штуку'), rate('vinyl-pack', 'За лист')], details: 'Стикерпаки и наборы' },
    { id: 'vizitki', name: 'Визитки', tags: 'визитка визиток визитные карточки', href: '/vizitki#paper-calc-title', main: [rate('business-cards')] },
    { id: 'listovki', name: 'Листовки и флаеры', tags: 'листовка листовок флайер флайеры', href: '/poligrafiya#paper-calc-title', main: [leafletTable(true)], more: [leafletTable(false)], details: 'А3, А5, А6 и еврофлаеры' },
    { id: 'bloknoty', name: 'Блокноты', tags: 'блокнотов блокнотах', href: '/bloknoty#paper-calc-title', main: [rate('notebook')] },
    { id: 'kalendari', name: 'Календари', tags: 'календарей', href: '/kalendari#calc-title', main: [rate('cal-desk')],
      more: [rate('cal-quarterly'), rate('cal-wall'), rate('cal-pocket', 'Тираж')], details: 'Квартальные, настенные и карманные календари' },
    { id: 'dokumenty', name: 'Печать документов', main: [rate('office', 'За лист')] },
    { id: 'bannery', name: 'Широкоформатная печать', tags: 'баннеры плёнка пленка таблички ПВХ', href: '/shirokoformatnaya-pechat#paper-calc-title', main: [rate('wide-print', 'Материал')], note: 'Монтаж и сложная резка — по договорённости. Укажите размеры и количество.' },
  ] },
];

// Single runs (e.g. 96 cards) are exact. Open-ended ranges stop at the next tier or product limit.
export function runBounds(table: Rate) {
  const runs = table.columns.map(label => label.match(/^(от )?(\d+)(?:–(\d+))? шт$/));
  return runs.map((match, index) => {
    if (!match) return;
    const min = Number(match[2]);
    const next = runs[index + 1];
    const max = match[1] ? (next ? Number(next[2]) - 1 : table.max) : Number(match[3] ?? min);
    return { min, max };
  });
}
