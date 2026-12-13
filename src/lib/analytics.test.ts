import { afterEach, expect, test, vi } from 'vitest';
import { entrySource, goalForLink, trackGoal } from './analytics';

afterEach(() => vi.unstubAllGlobals());

test.each([
  ['tel:+79521142350', 'phone_click'],
  ['https://t.me/msuvenirov39zakaz', 'telegram_click'],
  ['https://max.ru/u/example', 'max_click'],
  ['https://t.me.attacker.test/user', null],
  ['https://max.ru@attacker.test/user', null],
  ['https://example.test/?to=https://t.me/user', null],
  ['javascript:alert(1)', null],
  ['/konstruktor', null],
])('определяет только подключённые каналы: %s', (href, goal) => {
  expect(goalForLink(href)).toBe(goal);
});

test('передаёт только имя события, без контактов и параметров', () => {
  const dispatchEvent = vi.fn();
  vi.stubGlobal('window', { dispatchEvent });
  trackGoal('order_success');
  expect(dispatchEvent).toHaveBeenCalledTimes(1);
  expect(dispatchEvent.mock.calls[0][0]).toMatchObject({ type: 'msuvenirov:analytics-goal', detail: 'order_success' });
});

test('ошибка аналитики не мешает результату сохранённой заявки', () => {
  vi.stubGlobal('window', { dispatchEvent: () => { throw new Error('analytics unavailable'); } });
  expect(() => trackGoal('order_success')).not.toThrow();
});

test.each([
  ['?utm_source=vk&email=private', '', 'vk'],
  ['?utm_source=private', 'https://google.ru/search?q=private', 'google'],
  ['?yclid=123', '', 'direct_ads'],
  ['smeta#v1.safe', '', 'share'],
  ['smeta#v1.safe', 'https://msuvenirov.ru/price', undefined],
  ['?utm_source=qr', '', 'qr'],
  ['', 'https://yandex.ru/maps/org/123', 'yandex_maps'],
  ['', 'https://yandex.ru.example.org', 'other'],
  ['', 'https://msuvenirov.ru/price#private', undefined],
  ['', '', undefined],
])('источник ограничен фиксированной категорией', (suffix, referrer, result) => {
  expect(entrySource(new URL('https://msuvenirov.ru/' + suffix), referrer)).toBe(result);
});
