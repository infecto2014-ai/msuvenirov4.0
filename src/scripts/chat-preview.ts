import { bindChatViewport, showMessageTime } from './chat-composer';
import { bindChatQuote } from './chat-quote';

// GitHub Pages has no inbox. Keep this conversation in the page DOM only.
let open: (() => void) | undefined;

export function openConversation() {
  open ??= bindPreview();
  open();
}

function bindPreview() {
  const dialog = document.querySelector<HTMLDialogElement>('#workshop-chat')!;
  const field = dialog.querySelector<HTMLTextAreaElement>('#workshop-chat-text')!;
  const submit = dialog.querySelector<HTMLButtonElement>('.chat-send')!;
  const messages = document.getElementById('workshop-chat-messages')!;
  const history = document.getElementById('workshop-chat-history')!;
  const status = document.getElementById('workshop-chat-status')!;
  const note = document.getElementById('workshop-chat-note')!;
  const quote = bindChatQuote(update);
  let responding = false;

  function update() {
    const text = quote.message(field.value);
    const tooLong = text.length > field.maxLength;
    submit.disabled = responding || !text || tooLong;
    note.textContent = tooLong ? 'Сократите сообщение на ' + (text.length - field.maxLength) + ' симв.' : '';
  }

  function append(role: 'client' | 'operator', text: string) {
    const row = document.createElement('article');
    row.dataset.role = role;
    const author = document.createElement('strong');
    author.textContent = role === 'client' ? 'Вы' : 'Пример ответа';
    const body = document.createElement('p');
    body.textContent = text;
    const time = document.createElement('small');
    const sentAt = Date.now();
    showMessageTime(time, { sentAt });
    row.append(author, body, time);
    messages.append(row);
    history.scrollTop = history.scrollHeight;
    return () => showMessageTime(time, { sentAt, receivedAt: Date.now() });
  }

  bindChatViewport(dialog);
  field.addEventListener('input', update);
  field.form!.addEventListener('submit', event => {
    event.preventDefault();
    if (submit.disabled) return;
    const receive = append('client', quote.message(field.value));
    field.value = '';
    field.style.height = '';
    quote.clear();
    responding = true;
    update();
    window.setTimeout(() => {
      receive();
      status.textContent = 'Павел печатает…';
    }, 500);
    window.setTimeout(() => {
      append('operator', 'Это демонстрация чата. Чтобы обсудить заказ, перейдите на сайт мастерской.')();
      status.textContent = 'Мастерская сувениров';
      responding = false;
      update();
    }, 2400);
  });
  dialog.addEventListener('close', quote.stop);
  return () => {
    quote.start();
    if (matchMedia('(pointer: fine)').matches) field.focus({ preventScroll: true });
  };
}
