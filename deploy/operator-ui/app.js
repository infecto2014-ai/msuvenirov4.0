const byId = id => document.getElementById(id);
const list = byId('dialogs');
const log = byId('messages');
const form = byId('composer');
const input = byId('reply');
const send = byId('send');
const heading = byId('dialog-heading');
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
let selected = null;
let listRequest;
let threadRequest;
let shownIds = [];
let delivered = '';
let access = 'checking';
let pushStarted = false;

function showLogin() {
  stopReading();
  access = 'locked';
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
  const id = new URL(location.href).searchParams.get('dialog');
  if (id) setLinkedDialog(id);
  if (!pushStarted) {
    pushStarted = true;
    void import('./notifications.js').then(module => module.start()).catch(() => {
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
      poll();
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

async function request(path, { controller = new AbortController(), ...options } = {}) {
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch('/operator/api/dialogs' + path, {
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
    byId('send-status').textContent = '';
    return;
  }
  const draft = draftFor(selected);
  if (input.value !== draft.text) input.value = draft.text;
  input.readOnly = draft.sending;
  send.disabled = !draft.text.trim() || draft.sending;
  send.textContent = draft.sending ? 'Отправляем…' : draft.pending ? 'Повторить' : 'Отправить';
  byId('send-status').textContent = draft.note;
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
  try {
    const { dialogs } = await request('', { controller });
    if (listRequest !== controller) return;
    showWorkspace();
    const ids = new Set(dialogs.map(dialog => dialog.id));
    for (const [id, row] of rows) {
      if (!ids.has(id)) {
        row.item.remove();
        rows.delete(id);
        drafts.delete(id);
      }
    }
    for (const [index, dialog] of dialogs.entries()) {
      const row = rows.get(dialog.id) || createRow(dialog.id);
      rows.set(dialog.id, row);
      row.name.textContent = dialog.label;
      if (dialog.id === selected) heading.textContent = dialog.label;
      row.preview.textContent = dialog.lastText || '';
      row.badge.hidden = !dialog.needsReply;
      row.button.setAttribute('aria-current', String(dialog.id === selected));
      if (list.children[index] !== row.item) list.insertBefore(row.item, list.children[index] || null);
    }
    byId('list-status').textContent = dialogs.length ? '' : 'Пока нет диалогов.';
    if (selected && !ids.has(selected)) {
      select(null);
      byId('list-status').textContent = 'Открытый диалог завершён.';
    }
  } catch (error) {
    if (listRequest === controller) {
      const status = byId(access === 'open' ? 'list-status' : 'entry-status');
      status.textContent = problem(error, 'Не удалось обновить список. Пробуем ещё раз…');
    }
  } finally {
    if (listRequest === controller) listRequest = null;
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
  log.append(article);
}

async function refreshThread() {
  if (access !== 'open' || !selected || threadRequest || document.hidden) return;
  const id = selected;
  const controller = new AbortController();
  threadRequest = controller;
  try {
    const { messages } = await request('/' + encodeURIComponent(id), { controller });
    if (threadRequest !== controller || selected !== id) return;
    byId('thread-status').textContent = messages.length ? '' : 'Сообщений пока нет.';
    const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
    if (!shownIds.every((oldId, i) => oldId === messages[i]?.id)) {
      log.replaceChildren();
      shownIds = [];
    }
    for (const message of messages.slice(shownIds.length)) {
      appendMessage(message);
      shownIds.push(message.id);
    }
    if (nearBottom || delivered === id) log.scrollTop = log.scrollHeight;
    delivered = '';
  } catch (error) {
    if (threadRequest === controller) byId('thread-status').textContent = problem(error, 'Не удалось загрузить переписку. Пробуем ещё раз…');
  } finally {
    if (threadRequest === controller) threadRequest = null;
  }
}

function select(id) {
  if (photoViewer.open) photoViewer.close();
  const previous = selected;
  threadRequest?.abort();
  threadRequest = null;
  rows.get(previous)?.button.setAttribute('aria-current', 'false');
  selected = id;
  log.replaceChildren();
  shownIds = [];
  delivered = '';
  byId('thread-status').textContent = id ? 'Загружаем переписку…' : '';
  const row = rows.get(id);
  row?.button.setAttribute('aria-current', 'true');
  heading.textContent = row ? row.name.textContent : id ? 'Диалог посетителя' : 'Выберите диалог';
  document.body.classList.toggle('has-dialog', Boolean(id));
  showComposer();
  if (id) {
    heading.focus();
    void refreshThread();
  } else {
    (rows.get(previous)?.button || byId('inbox-heading')).focus();
  }
}

input.addEventListener('input', () => {
  if (!selected) return;
  const draft = draftFor(selected);
  draft.text = input.value;
  if (draft.pending?.text !== draft.text.trim()) draft.pending = null;
  draft.note = '';
  showComposer();
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  const id = selected;
  if (!id) return;
  const draft = draftFor(id);
  const text = draft.text.trim();
  if (!text || draft.sending) return;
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
function setLinkedDialog(id) {
  const valid = typeof id === 'string' && idPattern.test(id) ? id : null;
  const url = new URL(location.href);
  if (valid) url.searchParams.set('dialog', valid);
  else url.searchParams.delete('dialog');
  history.replaceState(null, '', url);
  if (access === 'open') select(valid);
}
navigator.serviceWorker?.addEventListener('message', event => {
  if (event.data?.type === 'open-dialog') {
    setLinkedDialog(event.data.dialogId);
    event.ports[0]?.postMessage('opened');
  }
});
byId('back').addEventListener('click', () => setLinkedDialog(null));
function poll() {
  if (!document.hidden) {
    void refreshList();
    void refreshThread();
  }
}
function stopReading() {
  listRequest?.abort();
  threadRequest?.abort();
  listRequest = threadRequest = null;
}
document.addEventListener('visibilitychange', () => document.hidden ? stopReading() : poll());
window.addEventListener('pagehide', () => {
  showLogin();
  access = 'checking';
  byId('login-form').hidden = true;
  byId('entry-status').hidden = false;
});
window.addEventListener('pageshow', poll);
window.addEventListener('online', poll);
window.setInterval(poll, 4000);
poll();
