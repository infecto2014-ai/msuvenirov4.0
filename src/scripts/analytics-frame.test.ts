import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, test, vi } from 'vitest';

function frame() {
  const parent = {};
  const listeners = new Set<(e: unknown) => void>();
  const window = {
    parent, ym: undefined as any,
    addEventListener: (_: string, fn: (e: unknown) => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: (e: unknown) => void) => listeners.delete(fn),
  };
  const append = vi.fn();
  const document = { head: { append }, createElement: () => ({}) };
  const html = readFileSync(new URL('../../public/analytics-frame/index.html', import.meta.url), 'utf8');
  runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)![1], { window, document, location: { origin: 'https://msuvenirov.ru' }, URL, Date });
  const send = (data: unknown, origin = 'https://msuvenirov.ru', source = parent) => {
    for (const listener of [...listeners]) listener({ data, origin, source });
  };
  return { window, append, send };
}
const view = { type: 'analytics:view', page: 'https://msuvenirov.ru/', counter: 108361089 };

test('один просмотр и одна загрузка при повторном сообщении view', () => {
  const f = frame();
  f.send(view); f.send(view);
  expect(f.append).toHaveBeenCalledTimes(1);
  const calls = f.window.ym.a.map((args: IArguments) => Array.from(args));
  expect(calls.map((args: unknown[]) => args[1])).toEqual(['init', 'hit']);
  expect(calls[0][2]).toMatchObject({ defer: true, webvisor: false, trackLinks: false });
});

test('после view принимает только разрешённые цели от родителя без параметров', () => {
  const f = frame(); f.send(view);
  for (const goal of ['phone_click', 'telegram_click', 'max_click', 'order_success']) {
    f.send({ type: 'analytics:goal', goal, contact: 'private@example.test' });
  }
  const calls = f.window.ym.a.map((args: IArguments) => Array.from(args));
  expect(calls.slice(2)).toEqual(['phone_click', 'telegram_click', 'max_click', 'order_success'].map(goal => [108361089, 'reachGoal', goal]));
});

test('игнорирует чужой origin, другое окно, неизвестную цель и цели до view', () => {
  const f = frame();
  f.send({ type: 'analytics:goal', goal: 'order_success' });
  f.send(view, 'https://attacker.test'); f.send(view, undefined, {});
  expect(f.append).not.toHaveBeenCalled();
  f.send(view);
  f.send({ type: 'analytics:goal', goal: 'order_success' }, 'https://attacker.test');
  f.send({ type: 'analytics:goal', goal: 'order_success' }, undefined, {});
  f.send({ type: 'analytics:goal', goal: 'private@example.test' });
  expect(f.window.ym.a).toHaveLength(2);
});
