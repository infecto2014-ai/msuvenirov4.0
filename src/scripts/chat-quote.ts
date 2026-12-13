import { chatQuoteText } from '@/lib/chat-quote';
import { ESTIMATE_EVENT, getEstimate } from '@/lib/estimate';

function options() {
  const sources = new Map<string, string>();
  const slots = document.querySelectorAll<HTMLElement>('.calc-chat-slot[data-chat-quote]');
  for (const [index, slot] of Array.from(slots).entries()) {
    if (!slot.closest('[hidden]') && slot.dataset.chatQuote) {
      sources.set(slots.length === 1 ? 'Текущий расчёт' : 'Расчёт ' + (index + 1), slot.dataset.chatQuote);
    }
  }
  for (const [index, item] of getEstimate().entries()) {
    if (!item.calc || item.note) continue;
    const unit = item.calc.cat === 'transfers' || item.calc.product === 'vinyl-pack'
      ? 'л.' : item.calc.product === 'sticker-pack' ? 'наб.' : 'шт.';
    const line = chatQuoteText(item, unit);
    if (line && !Array.from(sources.values()).includes(line)) sources.set('Смета · ' + (index + 1) + '. ' + item.title, line);
  }
  return sources;
}

export function bindChatQuote(onChange: () => void) {
  const block = document.getElementById('workshop-chat-quote')!;
  const toggle = document.getElementById('chat-quote-toggle')!;
  const details = document.getElementById('chat-quote-details')!;
  const include = document.querySelector<HTMLInputElement>('#chat-include')!;
  const source = document.querySelector<HTMLSelectElement>('#chat-source')!;
  const preview = document.getElementById('chat-preview')!;

  function select() {
    preview.textContent = source.value;
    onChange();
  }

  function refresh() {
    const previous = source.selectedOptions[0];
    const lines = options();
    source.replaceChildren(...Array.from(lines, ([label, value]) => new Option(label, value)));
    // A saved copy of the old total must not replace the live calculation after an edit.
    if (previous && lines.get(previous.label) === previous.value) source.value = previous.value;
    else include.checked = false;
    source.hidden = lines.size < 2;
    block.hidden = !lines.size;
    select();
  }

  toggle.addEventListener('click', () => {
    details.hidden = !details.hidden;
    if (details.hidden) include.checked = false;
    toggle.setAttribute('aria-expanded', String(!details.hidden));
    toggle.title = details.hidden ? 'Показать расчёт' : 'Скрыть расчёт';
    toggle.setAttribute('aria-label', toggle.title);
    onChange();
  });

  const observer = new MutationObserver(refresh);
  include.addEventListener('change', onChange);
  source.addEventListener('change', select);
  return {
    message(value: string) {
      return [value.trim(), !block.hidden && !details.hidden && include.checked && source.value].filter(Boolean).join('\n');
    },
    clear() { include.checked = false; },
    start() {
      refresh();
      const main = document.querySelector('main');
      if (main) observer.observe(main, { subtree: true, attributes: true, attributeFilter: ['data-chat-quote'] });
      window.addEventListener(ESTIMATE_EVENT, refresh);
    },
    stop() {
      observer.disconnect();
      window.removeEventListener(ESTIMATE_EVENT, refresh);
    },
  };
}
