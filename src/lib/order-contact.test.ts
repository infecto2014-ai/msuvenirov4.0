import { expect, test } from 'vitest';
import { normalizePhone, orderContact, validateContact } from './order-contact';

test.each([
  ['9216137620', '+79216137620'],
  ['(921) 613-76-20', '+79216137620'],
  ['89216137620', '+79216137620'],
  ['7 (921) 613-76-20', '+79216137620'],
  ['+7 (921) 613-76-20', '+79216137620'],
  ['+49 30 123456', '+4930123456'],
])('нормализует телефон %s', (input, expected) => {
  expect(normalizePhone(input)).toBe(expected);
  expect(validateContact('phone', input)).toBe(true);
});

test.each(['921613762', '921613762000', 'abc9216137620', '9216137620@', '+7+9216137620'])('не превращает ошибочный контакт в телефон: %s', value => {
  expect(validateContact('phone', value)).toBe(false);
});

test('определяет один контакт без выбора канала', () => {
  expect(orderContact(' 9216137620 ')).toEqual({ method: 'phone', contact: '+79216137620' });
  expect(orderContact(' user+order@example.ru ')).toEqual({ method: 'email', contact: 'user+order@example.ru' });
  const telegram = orderContact('@example_user');
  expect(validateContact(telegram.method, telegram.contact)).toBe(false);
});
