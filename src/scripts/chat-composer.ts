const zone = 'Europe/Kaliningrad';
const clock = new Intl.DateTimeFormat('ru-RU', { timeZone: zone, hour: '2-digit', minute: '2-digit' });
const full = new Intl.DateTimeFormat('ru-RU', { timeZone: zone, dateStyle: 'short', timeStyle: 'medium' });

export type ChatTimes = { sentAt?: number | null; receivedAt?: number | null };

export function showMessageTime(el: HTMLElement, { sentAt, receivedAt }: ChatTimes, fallback = '') {
  const format = (formatter: Intl.DateTimeFormat) => sentAt
    ? 'Отправлено ' + formatter.format(sentAt) + (receivedAt ? ' · Получено ' + formatter.format(receivedAt) : '')
    : fallback;
  const label = format(clock);
  if (el.textContent !== label) el.textContent = label;
  if (sentAt) el.title = format(full) + ' (Калининград)';
}

export function bindChatViewport(dialog: HTMLDialogElement) {
  const viewport = window.visualViewport;
  function sizePanel() {
    if (!viewport) return;
    dialog.style.setProperty('--chat-visible-height', viewport.height + 'px');
    const inset = document.documentElement.clientHeight - viewport.offsetTop - viewport.height;
    dialog.style.setProperty('--chat-keyboard', Math.max(0, inset) + 'px');
  }
  viewport?.addEventListener('resize', sizePanel);
  viewport?.addEventListener('scroll', sizePanel);
  sizePanel();
}
