import { describe, expect, it } from 'vitest';
import { sections } from '@/data/price-list';
import { matchesPriceSearch, priceSearchIndex, priceSearchTerms } from './price-search';

function matches(query: string, text: string) {
  return matchesPriceSearch(priceSearchTerms(query), priceSearchIndex(text));
}

describe('поиск по прайсу', () => {
  it.each([
    ['ЁЛОЧНЫХ шаров', 'Ёлочные шары'],
    ['детских футболок', 'Детская футболка с принтом'],
    ['пивными кружками', 'Пивная кружка'],
    ['зеркала', 'Зеркальца · зеркало'],
    ['бейсболок', 'Кепки'],
    ['печать на толстовках', 'Худи'],
    ['сумок с лого', 'Хлопковый шоппер с принтом'],
    ['визитных карточек', 'Визитки'],
    ['записных книжек', 'Блокноты'],
    ['листовок A-4', 'Флайеры А4'],
    ['3-Д объёмная наклейка', 'Объемные 3D стикеры'],
    ['ДТФ термотрансфер', 'DTF и сублимация листами · термотрансферы'],
    ['круж', 'Кружки'],
  ])('находит «%s» в «%s»', (query, text) => {
    expect(matches(query, text)).toBe(true);
  });

  it('требует все слова и не находит подстроку в середине слова', () => {
    expect(matches('виниловые наклейки', 'Виниловые магниты')).toBe(false);
    expect(matches('3d кружка', 'Кружки с печатью')).toBe(false);
    expect(matches('ружка', 'Кружки')).toBe(false);
    expect(matches('30', 'Кружка 330 мл')).toBe(false);
    expect(priceSearchTerms(' ,. ')).toEqual([]);
  });

  it('находит реальные разделы по названиям, тегам и строкам таблиц', () => {
    const items = sections.flatMap(group => group.items);
    const find = (query: string) => items.filter(item => matches(query, [
      item.name, item.tags, item.details,
      ...[...item.main, ...(item.more ?? [])].flatMap(rate => [rate.title, ...rate.rows.map(row => row.label)]),
    ].join(' '))).map(item => item.id);

    expect(find('кружка с логотипом')).toEqual(['kruzhki']);
    expect(find('фото на кружке')).toContain('kruzhki');
    expect(find('печать на своей футболке')).toContain('svoi');
    expect(find('кружка 600 мл')).toEqual(['kruzhki']);
    expect(find('поло')).toEqual(['polo']);
    expect(find('листовка A 5')).toEqual(['listovki']);
    expect(find('виниловые наклейки')).toEqual(['nakleyki']);
    expect(find('дтф листы')).toEqual(['dtf']);
    expect(find('насос для аквариума')).toEqual([]);
  });
});
