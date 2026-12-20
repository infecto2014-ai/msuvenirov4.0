import { createOrders } from './orders.js';

const byId = id => document.getElementById(id);
// Styles download in parallel without holding up the first paint or the API.
const style = byId('styles');
style.media = 'all';
function checkStyles() {
  if (style.sheet) return;
  style.href = './app.css?retry=' + Date.now();
  setTimeout(checkStyles, 15000);
}
setTimeout(checkStyles, 8000);
const list = byId('dialogs');
const log = byId('messages');
const form = byId('composer');
const input = byId('reply');
const send = byId('send');
const heading = byId('dialog-heading');
const resolveButton = byId('resolve');
const resolveStatus = byId('resolve-status');
const clientTyping = byId('client-typing');
const clientTypingText = 'Клиент печатает…';
const clientTypingMaxAge = 6000;
const timeZone = 'Europe/Kaliningrad';
const messageClock = new Intl.DateTimeFormat('ru-RU', { timeZone, hour: '2-digit', minute: '2-digit' });
const messageDate = new Intl.DateTimeFormat('ru-RU', {
  timeZone, year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit',
});
const template = byId('reply-template');
const soundToggle = byId('sound-toggle');
const soundStatus = byId('sound-status');
const photoViewer = byId('photo-viewer');
const fullPhoto = byId('photo-full');
const photoError = byId('photo-error');
let photoOpener;

byId('photo-close').addEventListener('click', () => photoViewer.close());
photoViewer.addEventListener('click', event => {
  if (event.target === photoViewer) photoViewer.close();
});
photoViewer.addEventListener('close', () => {
  if (photoViewer.open) return;
  fullPhoto.removeAttribute('src');
  if (photoOpener?.isConnected) photoOpener.focus({ preventScroll: true });
  photoOpener = null;
});
fullPhoto.addEventListener('error', () => {
  if (!photoViewer.open || !fullPhoto.hasAttribute('src')) return;
  fullPhoto.hidden = true;
  photoError.hidden = false;
});

const drafts = new Map();
const rows = new Map();
const resolving = new Set();
const typingRequests = new Map();
let readInbox = false;
let audioContext;
let typingId;
let typingUntil = 0;
let lastTypingSignal = 0;
let typingTimer;
let selected = null;
let listRequest;
let threadRequest;
let receiptRequest;
let listTypingTimer;
let threadTypingTimer;
let shownIds = [];
const shownTimes = new Map();
let delivered = '';
let access = 'checking';
let pushStarted = false;
let workerReady;

const connection = byId('connection');
const recovery = byId('recovery');
const retry = byId('retry');
const interrupted = new Set();
const orders = createOrders({ request, playNewMessage, messageDate, open: setLinkedOrder });

function showConnection() {
  const offline = !navigator.onLine;
  const trouble = offline || interrupted.size > 0;
  connection.hidden = access !== 'open';
  connection.classList.toggle('pending', trouble);
  const label = offline ? 'Нет сети' : trouble ? 'Сбой связи' : 'На связи';
  if (connection.textContent !== label) connection.textContent = label;
  recovery.hidden = !trouble;
  const note = offline ? 'Нет сети. Продолжим при подключении.'
    : 'Связь прервалась. Пробуем снова…';
  if (byId('recovery-note').textContent !== note) byId('recovery-note').textContent = note;
  retry.disabled = offline;
  if (access === 'checking') byId('entry-status').hidden = trouble;
}

// Only read requests are retried. Sending a reply always requires an explicit action.
function reconnect() {
  if (access === 'checking') byId('entry-status').textContent = 'Открываем кабинет…';
  cancelReads();
  poll();
  showConnection();
}

function cancelReads() {
  orders.cancel();
  listRequest?.abort();
  threadRequest?.abort();
  listRequest = threadRequest = null;
}

retry.addEventListener('click', reconnect);
window.addEventListener('offline', () => {
  cancelReads();
  showConnection();
});
window.addEventListener('online', reconnect);

function showLogin() {
  stopReading();
  access = 'locked';
  orders.clear();
  interrupted.clear();
  showConnection();
  readInbox = false;
  void audioContext?.suspend().catch(() => {});
  soundToggle.setAttribute('aria-pressed', 'false');
  soundStatus.textContent = '';
  pushStarted = false;
  byId('workspace').hidden = byId('logout').hidden = byId('entry-status').hidden = true;
  byId('login-form').hidden = false;
  drafts.clear();
  rows.clear();
  list.replaceChildren();
  select(null);
}

function showWorkspace() {
  if (access === 'open') return;
  access = 'open';
  byId('workspace').hidden = byId('logout').hidden = false;
  byId('login-form').hidden = byId('entry-status').hidden = true;
  const params = new URL(location.href).searchParams;
  if (params.has('dialog') || params.has('chat')) setLinkedDialog(params.get('dialog'));
  else setLinkedOrder(params.get('order'));
  void orders.refresh();
  if (!pushStarted) {
    pushStarted = true;
    void import('./notifications.js').then(module => module.start(workerReady)).catch(() => {
      byId('push-status').textContent = 'Не удалось загрузить настройки уведомлений.';
    });
  }
}

byId('login-form').addEventListener('submit', async event => {
  event.preventDefault();
  const button = byId('login-submit');
  if (button.disabled) return;
  button.disabled = true;
  byId('login-status').textContent = 'Входим…';
  try {
    const response = await fetch('/operator/api/login', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(15000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: byId('username').value, password: byId('password').value }),
    });
    if (response.ok) {
      byId('password').value = '';
      byId('login-status').textContent = '';
      byId('login-form').hidden = true;
      byId('entry-status').textContent = 'Открываем кабинет…';
      byId('entry-status').hidden = false;
      access = 'checking';
      reconnect();
      return;
    }
    byId('login-status').textContent = response.status === 401 ? 'Проверьте логин и пароль.'
      : response.status === 429 ? 'Слишком много попыток. Попробуйте через 15 минут.' : 'Не удалось войти. Повторите попытку.';
  } catch {
    byId('login-status').textContent = 'Проверьте соединение и попробуйте ещё раз.';
  } finally { button.disabled = false; }
});

byId('logout').addEventListener('click', async () => {
  const button = byId('logout');
  button.disabled = true;
  try {
    let subscription;
    if (window.Notification?.permission === 'granted') {
      const registration = await navigator.serviceWorker?.getRegistration('./').catch(() => null);
      subscription = await registration?.pushManager?.getSubscription().catch(() => null);
    }
    const response = await fetch('/operator/api/logout', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(15000),
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: subscription?.endpoint }),
    });
    if (!response.ok) throw new Error();
    showLogin();
    await subscription?.unsubscribe().catch(() => {});
    location.replace(location.pathname);
  } catch {
    byId('entry-status').textContent = 'Не удалось выйти. Проверьте соединение и повторите.';
    byId('entry-status').hidden = false;
  } finally { button.disabled = false; }
});

async function request(path, { controller = new AbortController(), resource = 'dialogs', ...options } = {}) {
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch('/operator/api/' + resource + path, {
      credentials: 'same-origin', cache: 'no-store', signal: controller.signal, ...options,
    });
    if (response.status === 401 && !controller.signal.aborted) showLogin();
    if (!response.ok) throw Object.assign(new Error(), { status: response.status });
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

function problem(error, fallback) {
  if (error.status === 401 || error.status === 403) return 'Доступ закрыт. Войдите в кабинет заново.';
  if (error.status === 404 || error.status === 410) return 'Диалог закрыт.';
  if (error.status === 429) return 'Слишком много запросов. Попробуйте чуть позже.';
  return fallback;
}

function draftFor(id) {
  if (!drafts.has(id)) drafts.set(id, { text: '', pending: null, sending: false, note: '' });
  return drafts.get(id);
}

function showComposer() {
  form.hidden = !selected;
  if (!selected) {
    input.value = '';
    template.selectedIndex = 0;
    byId('send-status').textContent = '';
    return;
  }
  const draft = draftFor(selected);
  if (input.value !== draft.text) input.value = draft.text;
  input.readOnly = draft.sending;
  template.disabled = draft.sending;
  send.disabled = !draft.text.trim() || draft.sending;
  send.textContent = draft.sending ? 'Отправляем…' : draft.pending ? 'Повторить' : 'Отправить';
  byId('send-status').textContent = draft.note;
}

soundToggle.addEventListener('click', async () => {
  soundToggle.disabled = true;
  try {
    if (soundToggle.getAttribute('aria-pressed') === 'true') {
      await audioContext.suspend();
      soundToggle.setAttribute('aria-pressed', 'false');
      return;
    }
    audioContext ??= new AudioContext();
    await audioContext.resume();
    soundToggle.setAttribute('aria-pressed', 'true');
    soundStatus.textContent = '';
  } catch {
    soundStatus.textContent = 'Звук недоступен в этом браузере.';
  } finally {
    soundToggle.disabled = false;
  }
});

function playNewMessage() {
  if (soundToggle.getAttribute('aria-pressed') !== 'true' || audioContext?.state !== 'running') return;
  const start = audioContext.currentTime;
  const tone = audioContext.createOscillator();
  const volume = audioContext.createGain();
  tone.frequency.setValueAtTime(660, start);
  tone.frequency.setValueAtTime(880, start + .08);
  volume.gain.setValueAtTime(0, start);
  volume.gain.linearRampToValueAtTime(.12, start + .02);
  volume.gain.exponentialRampToValueAtTime(.001, start + .22);
  tone.connect(volume).connect(audioContext.destination);
  tone.start(start);
  tone.stop(start + .22);
}

function showResolve() {
  const row = rows.get(selected);
  const lastId = shownIds.at(-1);
  resolveButton.hidden = !Number.isSafeInteger(row?.lastId) || row.lastId <= 0;
  resolveButton.disabled = resolveButton.hidden || lastId !== row.lastId || resolving.has(selected);
  resolveButton.textContent = row?.resolved ? 'Отменить' : 'Решено';
  resolveButton.setAttribute('aria-label', row?.resolved ? 'Отменить отметку «Решено»' : 'Отметить диалог как решённый');
  resolveButton.classList.toggle('is-resolved', Boolean(row?.resolved));
}

function postJson(path, data, controller) {
  return request(path, {
    controller, method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

resolveButton.addEventListener('click', async () => {
  const id = selected;
  const row = rows.get(id);
  if (!row || resolveButton.disabled) return;
  const { lastId, resolved } = row;
  resolving.add(id);
  resolveStatus.textContent = '';
  showResolve();
  try {
    await postJson('/' + encodeURIComponent(id) + '/resolve', { resolved: !resolved, lastId });
    if (selected === id) resolveStatus.textContent = resolved ? 'Диалог снова в работе.' : 'Диалог решён.';
  } catch (error) {
    if (selected === id) resolveStatus.textContent = error.status === 409
      ? 'Поступило новое сообщение. Проверьте переписку и повторите действие.'
      : problem(error, 'Не удалось изменить состояние диалога.');
  } finally {
    listRequest?.abort();
    listRequest = null;
    await refreshList();
    resolving.delete(id);
    showResolve();
    if (selected === id) void refreshThread();
  }
});

function sendTyping(id, typing) {
  let state = typingRequests.get(id);
  if (state) {
    state.next = typing === state.sending ? null : typing;
    return;
  }
  state = { sending: typing, next: null };
  typingRequests.set(id, state);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  void postJson('/' + encodeURIComponent(id) + '/typing', { typing }, controller).catch(() => {}).finally(() => {
    clearTimeout(timeout);
    typingRequests.delete(id);
    if (state.next !== null && access === 'open' && (!state.next || typingId === id)) sendTyping(id, state.next);
  });
}

function updateTyping() {
  if (!typingId) return;
  const now = Date.now();
  if (now >= typingUntil) {
    stopTyping();
    return;
  }
  if (now - lastTypingSignal >= 2500) {
    lastTypingSignal = now;
    sendTyping(typingId, true);
  }
  typingTimer = setTimeout(updateTyping, Math.min(typingUntil - now, lastTypingSignal + 2500 - now));
}

function stopTyping() {
  clearTimeout(typingTimer);
  if (typingId && access === 'open') sendTyping(typingId, false);
  typingId = null;
  lastTypingSignal = 0;
}

function trackTyping() {
  if (document.hidden || !input.value.trim()) {
    stopTyping();
    return;
  }
  clearTimeout(typingTimer);
  typingId = selected;
  typingUntil = Date.now() + 4000;
  updateTyping();
}

function showPreview(row, typing) {
  const text = typing ? clientTypingText : row.lastText;
  if (row.preview.textContent !== text) row.preview.textContent = text;
  row.preview.classList.toggle('is-typing', typing);
}

function clearListTyping() {
  clearTimeout(listTypingTimer);
  for (const row of rows.values()) showPreview(row, false);
}

function showClientTyping(typing) {
  clearTimeout(threadTypingTimer);
  const text = typing ? clientTypingText : '';
  if (clientTyping.textContent !== text) clientTyping.textContent = text;
  if (typing) threadTypingTimer = setTimeout(() => showClientTyping(false), clientTypingMaxAge);
}

function createRow(id) {
  const item = document.createElement('li');
  const button = document.createElement('button');
  const name = document.createElement('strong');
  const badge = document.createElement('span');
  const preview = document.createElement('span');
  badge.className = 'badge';
  badge.textContent = 'Нужен ответ';
  preview.className = 'preview';
  button.className = 'dialog';
  button.type = 'button';
  button.addEventListener('click', () => setLinkedDialog(id));
  button.append(name, badge, preview);
  item.append(button);
  return { item, button, name, badge, preview };
}

async function refreshList() {
  if (access === 'locked' || listRequest || document.hidden) return;
  const controller = new AbortController();
  listRequest = controller;
  const slow = setTimeout(() => {
    if (listRequest !== controller) return;
    interrupted.add('list');
    showConnection();
  }, 6000);
  try {
    const { dialogs } = await request('', { controller });
    if (listRequest !== controller) return;
    if (!Array.isArray(dialogs)) throw new Error('Invalid list');
    interrupted.delete('list');
    showWorkspace();
    const ids = new Set(dialogs.map(dialog => dialog.id));
    let newMessage = false;
    for (const [id, row] of rows) {
      if (!ids.has(id)) {
        row.item.remove();
        rows.delete(id);
        if (row.lastId != null) drafts.delete(id);
        else if (drafts.has(id)) {
          // A first-time visitor may pause typing before sending anything.
          setTimeout(() => { if (!rows.has(id)) drafts.delete(id); }, 60000);
        }
      }
    }
    for (const [index, dialog] of dialogs.entries()) {
      const row = rows.get(dialog.id) || createRow(dialog.id);
      rows.set(dialog.id, row);
      row.name.textContent = dialog.label;
      if (dialog.id === selected) heading.textContent = dialog.label;
      row.lastText = dialog.lastText || '';
      showPreview(row, dialog.typing === true);
      if (readInbox && dialog.needsReply && Number.isSafeInteger(dialog.lastId) && dialog.lastId > (row.lastId ?? 0)) {
        newMessage = true;
      }
      if (dialog.id === selected && row.lastId !== dialog.lastId) resolveStatus.textContent = '';
      row.lastId = dialog.lastId;
      row.resolved = dialog.resolved === true;
      row.badge.textContent = row.resolved ? 'Решено' : 'Нужен ответ';
      row.badge.classList.toggle('resolved', row.resolved);
      row.badge.hidden = !dialog.needsReply && !row.resolved;
      row.button.setAttribute('aria-current', String(dialog.id === selected));
      if (list.children[index] !== row.item) list.insertBefore(row.item, list.children[index] || null);
    }
    clearTimeout(listTypingTimer);
    listTypingTimer = setTimeout(clearListTyping, clientTypingMaxAge);
    byId('chat-count').textContent = dialogs.filter(d => d.needsReply).length || '';
    readInbox = true;
    if (newMessage) playNewMessage();
    showResolve();
    byId('list-status').textContent = dialogs.length ? '' : 'Пока нет диалогов.';
    if (selected && !ids.has(selected)) {
      select(null);
      byId('list-status').textContent = 'Открытый диалог сейчас недоступен.';
    }
  } catch (error) {
    if (listRequest === controller) {
      interrupted.add('list');
      if (access === 'open') byId('list-status').textContent = problem(error, 'Не удалось обновить список.');
    }
  } finally {
    clearTimeout(slow);
    if (listRequest === controller) {
      listRequest = null;
      showConnection();
    }
  }
}

function createMessageTime(label, stamp) {
  const time = document.createElement('time');
  const date = new Date(stamp);
  time.dateTime = date.toISOString();
  time.title = messageDate.format(date) + ' (Калининград)';
  time.textContent = label + ' ' + messageClock.format(date);
  return time;
}

function updateMessageTimes({ id, sentAt, receivedAt }) {
  const times = shownTimes.get(id);
  if (times.sentAt === sentAt && times.receivedAt === receivedAt) return;
  times.sentAt = sentAt;
  times.receivedAt = receivedAt;
  times.footer.replaceChildren();
  times.footer.hidden = !Number.isFinite(sentAt);
  if (times.footer.hidden) return;
  times.footer.append(createMessageTime('Отправлено', sentAt));
  if (Number.isFinite(receivedAt)) {
    times.footer.append(' · ', createMessageTime('Получено', receivedAt));
  }
}

function appendMessage(message) {
  const article = document.createElement('article');
  const operator = message.role === 'operator';
  article.className = operator ? 'message operator' : 'message';
  const author = document.createElement('strong');
  author.textContent = operator ? 'Вы' : 'Посетитель';
  const text = document.createElement('p');
  text.textContent = message.text;
  article.append(author, text);
  if (message.photo) {
    const thumbnail = document.createElement('button');
    thumbnail.type = 'button';
    thumbnail.className = 'photo-thumbnail';
    thumbnail.setAttribute('aria-haspopup', 'dialog');
    thumbnail.setAttribute('aria-controls', 'photo-viewer');
    const image = document.createElement('img');
    image.src = '/operator/api/dialogs/' + encodeURIComponent(selected) + '/photos/' + encodeURIComponent(message.id);
    image.alt = 'Открыть фотографию посетителя';
    image.loading = 'lazy';
    thumbnail.addEventListener('click', () => {
      photoOpener = thumbnail;
      fullPhoto.hidden = false;
      photoError.hidden = true;
      fullPhoto.src = image.src;
      photoViewer.showModal();
    });
    thumbnail.append(image);
    article.append(thumbnail);
  }
  const footer = document.createElement('footer');
  footer.className = 'message-times';
  footer.hidden = true;
  article.append(footer);
  shownTimes.set(message.id, { footer });
  log.append(article);
}

async function confirmReceipt(id, messages) {
  if (receiptRequest || document.hidden || selected !== id) return;
  const last = messages.findLast(message => message.role === 'client'
    && Number.isFinite(message.sentAt) && !Number.isFinite(message.receivedAt));
  if (!last) return;
  const controller = new AbortController();
  receiptRequest = controller;
  try {
    await postJson('/' + encodeURIComponent(id) + '/received', { lastId: last.id }, controller);
  } catch {
    // The next successful poll supplies the current receipt state and retries if needed.
  } finally {
    if (receiptRequest === controller) receiptRequest = null;
  }
}

async function refreshThread() {
  if (access !== 'open' || !selected || threadRequest || document.hidden) return;
  const id = selected;
  const controller = new AbortController();
  threadRequest = controller;
  try {
    const { messages, typing } = await request('/' + encodeURIComponent(id), { controller });
    if (threadRequest !== controller || selected !== id || document.hidden) return;
    interrupted.delete('thread');
    const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
    showClientTyping(typing === true);
    byId('thread-status').textContent = messages.length ? '' : 'Сообщений пока нет.';
    if (!shownIds.every((oldId, i) => oldId === messages[i]?.id)) {
      log.replaceChildren();
      shownIds = [];
      shownTimes.clear();
    }
    for (const message of messages.slice(shownIds.length)) {
      appendMessage(message);
      shownIds.push(message.id);
    }
    for (const message of messages) updateMessageTimes(message);
    if (nearBottom || delivered === id) log.scrollTop = log.scrollHeight;
    delivered = '';
    showResolve();
    void confirmReceipt(id, messages);
  } catch (error) {
    if (threadRequest === controller) {
      interrupted.add('thread');
      byId('thread-status').textContent = problem(error, 'Не удалось загрузить переписку. Пробуем ещё раз…');
    }
  } finally {
    if (threadRequest === controller) {
      threadRequest = null;
      showConnection();
    }
  }
}

function select(id) {
  if (photoViewer.open) photoViewer.close();
  const previous = selected;
  stopTyping();
  resolveStatus.textContent = '';
  threadRequest?.abort();
  receiptRequest?.abort();
  threadRequest = receiptRequest = null;
  showClientTyping(false);
  rows.get(previous)?.button.setAttribute('aria-current', 'false');
  interrupted.delete('thread');
  showConnection();
  selected = id;
  log.replaceChildren();
  shownIds = [];
  shownTimes.clear();
  delivered = '';
  byId('thread-status').textContent = id ? 'Загружаем переписку…' : '';
  const row = rows.get(id);
  row?.button.setAttribute('aria-current', 'true');
  heading.textContent = row ? row.name.textContent : id ? 'Диалог посетителя' : 'Выберите диалог';
  document.body.classList.toggle('has-dialog', Boolean(id));
  showComposer();
  showResolve();
  if (id) {
    heading.focus();
    void refreshThread();
  } else {
    (rows.get(previous)?.button || byId('inbox-heading')).focus();
  }
}

function updateDraft() {
  if (!selected) return;
  const draft = draftFor(selected);
  draft.text = input.value;
  if (draft.pending?.text !== draft.text.trim()) draft.pending = null;
  draft.note = '';
  showComposer();
}

input.addEventListener('input', () => {
  updateDraft();
  if (selected) trackTyping();
});

template.addEventListener('change', () => {
  const text = template.value;
  template.selectedIndex = 0;
  if (!selected || !text || input.readOnly) return;
  const start = input.selectionStart;
  const end = input.selectionEnd;
  const prefix = start && !/\s$/.test(input.value[start - 1]) ? ' ' : '';
  const suffix = end < input.value.length && !/^\s/.test(input.value[end]) ? ' ' : '';
  const limit = input.maxLength - input.value.length + end - start;
  if (limit < prefix.length + text.length + suffix.length) {
    const draft = draftFor(selected);
    draft.note = 'Шаблон не помещается. Сократите черновик или выделите текст для замены.';
    showComposer();
    return;
  }
  input.setRangeText(prefix + text + suffix, start, end, 'end');
  updateDraft();
  input.focus();
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  const id = selected;
  if (!id) return;
  const draft = draftFor(id);
  const text = draft.text.trim();
  if (!text || draft.sending) return;
  stopTyping();
  draft.pending ??= { text, submissionId: crypto.randomUUID() };
  draft.sending = true;
  draft.note = '';
  showComposer();
  try {
    await request('/' + encodeURIComponent(id), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(draft.pending),
    });
    draft.pending = null;
    draft.text = '';
    draft.note = 'Ответ отправлен.';
    if (selected === id) {
      delivered = id;
      threadRequest?.abort();
      threadRequest = null;
      void refreshThread();
    }
    void refreshList();
  } catch (error) {
    draft.note = problem(error, 'Не удалось подтвердить отправку. Нажмите «Повторить».');
  } finally {
    draft.sending = false;
    if (selected === id) showComposer();
  }
});

const idPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
function section(showOrders) {
  byId('orders-tab').setAttribute('aria-pressed', String(showOrders));
  byId('inbox-heading').setAttribute('aria-pressed', String(!showOrders));
  byId('order-list').hidden = byId('order-detail').hidden = !showOrders;
  list.hidden = byId('list-status').hidden = byId('chat-detail').hidden = showOrders;
}

function setLinkedOrder(id) {
  const valid = typeof id === 'string' && idPattern.test(id) ? id : null;
  const url = new URL(location.href);
  url.search = '';
  if (valid) url.searchParams.set('order', valid);
  history.replaceState(null, '', url);
  if (access !== 'open') return;
  if (selected) select(null);
  section(true);
  orders.select(valid);
}

byId('orders-tab').addEventListener('click', () => setLinkedOrder(null));
byId('inbox-heading').addEventListener('click', () => setLinkedDialog(null));
function setLinkedDialog(id) {
  const valid = typeof id === 'string' && idPattern.test(id) ? id : null;
  const url = new URL(location.href);
  url.search = '';
  if (valid) url.searchParams.set('dialog', valid);
  else url.searchParams.set('chat', '');
  history.replaceState(null, '', url);
  if (access !== 'open') return;
  section(false);
  orders.select(null);
  select(valid);
}
// Push and the static cache are optional, including in browsers blocking storage.
try {
  const worker = navigator.serviceWorker;
  workerReady = worker?.register('./sw.js', { scope: './', updateViaCache: 'none' })
    .then(() => worker.ready).catch(() => null);
  worker?.addEventListener('message', event => {
    if (event.data?.type === 'open-order') {
      setLinkedOrder(event.data.orderId);
      event.ports[0]?.postMessage('opened');
    }
    if (event.data?.type === 'open-dialog') {
      setLinkedDialog(event.data.dialogId);
      event.ports[0]?.postMessage('opened');
    }
  });
} catch { /* The inbox still works without a service worker. */ }
byId('back').addEventListener('click', () => setLinkedDialog(null));
function poll() {
  if (!document.hidden && navigator.onLine) {
    void refreshList();
    void refreshThread();
    if (access === 'open') void orders.refresh();
  }
}
function stopReading() {
  stopTyping();
  cancelReads();
  receiptRequest?.abort();
  receiptRequest = null;
  clearListTyping();
  showClientTyping(false);
}
document.addEventListener('visibilitychange', () => document.hidden ? stopReading() : poll());
window.addEventListener('pagehide', () => {
  showLogin();
  access = 'checking';
  byId('login-form').hidden = true;
  byId('entry-status').textContent = 'Открываем кабинет…';
  showConnection();
});
window.addEventListener('pageshow', event => { if (event.persisted) poll(); });
showConnection();
byId('reload').hidden = true;
window.setInterval(poll, 4000);
poll();
