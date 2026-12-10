import { afterEach, expect, test, vi } from 'vitest';
import { chatReadKey, readChatState, rememberChat } from './chat-unread';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('хранит только метку прочтения, не уменьшает её и удаляет с истечением диалога', () => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  vi.useFakeTimers();
  const session = { dialogId: 'a', expiresAt: Date.now() + 86400000, text: 'Тестовое сообщение' };
  rememberChat(session, 3);
  rememberChat(session, 1);
  expect(JSON.parse(values.get(chatReadKey)!)).toEqual({ dialogId: 'a', expiresAt: session.expiresAt, seen: 3 });
  vi.setSystemTime(session.expiresAt);
  expect(readChatState()).toBeNull();
  expect(values.size).toBe(0);
});

test('сохраняет счётчик на открытой странице при заполненном хранилище', () => {
  vi.stubGlobal('localStorage', {
    getItem: () => null,
    setItem: () => { throw new DOMException('Quota exceeded', 'QuotaExceededError'); },
    removeItem() {},
  });
  const session = { dialogId: 'b', expiresAt: Date.now() + 60000 };
  rememberChat(session, 2);
  expect(readChatState()).toEqual({ ...session, seen: 2 });
});
