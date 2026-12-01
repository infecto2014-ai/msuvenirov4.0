import { expect, test } from 'vitest';
import { editContactInput, formatPhone, normalizePhone, orderContact, validateContact } from './order-contact';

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

test.each([
  ['9', '9'],
  ['9216', '921 6'],
  ['9216137620', '921 613 76 20'],
  ['89216137620', '8 921 613 76 20'],
  ['79216137620', '7 921 613 76 20'],
  ['+79216137620', '+7 921 613 76 20'],
  ['+7 (921) 613-76-20', '+7 921 613 76 20'],
  ['user@example.ru', 'user@example.ru'],
  ['1234567@example.ru', '1234567@example.ru'],
  ['+49 30 123456', '+49 30 123456'],
  ['921613762000', '921613762000'],
  ['', ''],
])('оформляет номер пробелами без потери цифр: %s', (input, expected) => {
  expect(formatPhone(input)).toBe(expected);
});

test('после нормализации все российские варианты выглядят одинаково', () => {
  for (const input of ['9216137620', '89216137620', '79216137620', '+7 (921) 613-76-20']) {
    expect(formatPhone(orderContact(input).contact)).toBe('+7 921 613 76 20');
  }
});

test('сохраняет курсор при вводе цифры в середине номера', () => {
  expect(editContactInput('921 5613 76 2', '921 613 76 2', 5, 'insertText'))
    .toEqual({ value: '921 561 37 62', caret: 5 });
});

test.each([
  ['921613 76 20', 3, 'deleteContentBackward', '926 137 62 0', 2],
  ['921613 76 20', 3, 'deleteContentForward', '921 137 62 0', 3],
])('удаление возле пробела удаляет цифру, а не застревает на разделителе', (value, caret, type, expected, nextCaret) => {
  expect(editContactInput(value, '921 613 76 20', caret, type)).toEqual({ value: expected, caret: nextCaret });
});

test('цифровой адрес почты не получает пробелы от маски телефона', () => {
  expect(editContactInput('123 456 7@', '123 456 7', 10, 'insertText')).toEqual({ value: '1234567@', caret: 8 });
  expect(editContactInput('user name@example.ru', '921 613 76 20', 20, 'insertFromPaste').value).toBe('user name@example.ru');
});

test.each([
  ['9216137620', '+7 921 613 76 20'],
  ['89216137620', '+7 921 613 76 20'],
  ['79216137620', '+7 921 613 76 20'],
  ['1234567890@example.ru', '1234567890@example.ru'],
])('посимвольный ввод и выход из поля: %s', (typed, expected) => {
  let value = '', caret = 0;
  for (const character of typed) {
    const raw = value.slice(0, caret) + character + value.slice(caret);
    const next = editContactInput(raw, value, caret + 1, 'insertText');
    value = next.value;
    caret = next.caret;
  }
  const parsed = orderContact(value);
  expect(validateContact(parsed.method, parsed.contact)).toBe(true);
  expect(parsed.method === 'phone' ? formatPhone(parsed.contact) : parsed.contact).toBe(expected);
});
