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

export function bindChatComposer(dialog: HTMLDialogElement, field: HTMLTextAreaElement, updateComposer: () => void) {
  const questions = Array.from(dialog.querySelectorAll<HTMLButtonElement>('[data-question]'));
  field.addEventListener('input', () => {
    field.style.height = '44px';
    field.style.height = Math.max(44, field.scrollHeight) + 'px';
    for (const button of questions) button.setAttribute('aria-pressed', String(field.value === button.dataset.question));
    updateComposer();
  });
  for (const button of questions) {
    button.addEventListener('click', () => {
      const prompt = button.dataset.question!;
      if (!field.value.trim() || questions.some(item => item.dataset.question === field.value)) {
        field.value = prompt;
      } else if (!field.value.includes(prompt) && field.value.length + prompt.length + 1 <= field.maxLength) {
        field.value += ' ' + prompt;
      }
      field.dispatchEvent(new Event('input'));
      field.focus();
    });
  }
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
