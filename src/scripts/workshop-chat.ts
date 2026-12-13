import { bindChatQuote } from './chat-quote';
import { chatReadKey, forgetChat, readChatState, rememberChat } from '../lib/chat-unread';
import { readChatDraft, storeChatDraft, type ChatDraft, type ChatSession } from '../lib/chat-draft';

type Delivery = 'sending' | 'accepted' | 'unknown' | 'failed';
type Message = {
  id: string | number;
  submissionId?: string;
  role: 'client' | 'operator';
  text: string;
  status: Delivery;
  retryToken?: string;
  photo?: boolean;
};

type SelectedPhoto = { file: File; submissionId: string; dialogId: string };

class HttpError extends Error {
  constructor(readonly status: number) { super(); }
}

async function request<T>(url: string, body?: object, photoId?: string): Promise<T> {
  const file = body instanceof File ? body : null;
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: file && photoId ? { 'Content-Type': file.type, 'X-Submission-Id': photoId }
      : body ? { 'Content-Type': 'application/json', ...(url === '/api/chat/session' && { 'X-Chat-History': '1' }) } : {},
    body: file ?? (body ? JSON.stringify(body) : undefined),
    credentials: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(file ? 60000 : 10000),
  });
  if (!response.ok) throw new HttpError(response.status);
  return response.json();
}

function bindChat() {
  const dialog = document.querySelector<HTMLDialogElement>('#workshop-chat')!;
  const launcher = document.querySelector<HTMLButtonElement>('#workshop-chat-open')!;
  const badge = document.getElementById('workshop-chat-unread')!;
  const launchLabel = launcher.getAttribute('aria-label')!;
  const labels: Record<Delivery, string> = {
    sending: 'Отправляем…', accepted: dialog.dataset.acceptedLabel!,
    unknown: 'Доставка не подтверждена', failed: 'Отправка отклонена',
  };
  const fallback = document.getElementById('workshop-chat-fallback')!;
  const thread = document.getElementById('workshop-chat-thread')!;
  const history = document.getElementById('workshop-chat-history')!;
  const rowsContainer = document.getElementById('workshop-chat-messages')!;
  const note = document.getElementById('workshop-chat-note')!;
  const fileInput = document.querySelector<HTMLInputElement>('#workshop-chat-file')!;
  const attach = document.querySelector<HTMLButtonElement>('#workshop-chat-attach')!;
  const selection = document.getElementById('workshop-chat-selection')!;
  const filename = document.getElementById('workshop-chat-filename')!;
  const remove = document.querySelector<HTMLButtonElement>('#workshop-chat-remove')!;
  const refreshButton = document.querySelector<HTMLButtonElement>('#workshop-chat-refresh')!;
  const form = document.querySelector<HTMLFormElement>('#workshop-chat-form')!;
  const field = document.querySelector<HTMLTextAreaElement>('#workshop-chat-text')!;
  const submit = form.querySelector<HTMLButtonElement>('[type="submit"]')!;
  let session: ChatSession | null = null;
  let verifySession = true;
  let messages: Message[] = [];
  let draft = readChatDraft();
  let selectedPhoto: SelectedPhoto | null = null;
  let photoNote = '';
  let writing = false;
  let reading = false;
  let revision = 0;
  let timer: number | undefined;
  let checkingReplies = false;
  let lastCount: { dialogId: string; replies: number } | null = null;
  let expiryTimer: number | undefined;
  let connectionWarning = '';
  let draftStatus = 'Подтверждение не получено';
  const status = document.getElementById('workshop-chat-status')!;
  const questions = Array.from(dialog.querySelectorAll<HTMLButtonElement>('[data-question]'));
  const quote = bindChatQuote(updateComposer);
  type Snapshot = { messages: Message[]; online?: boolean; typing?: boolean };

  function showPresence(snapshot?: Snapshot) {
    const label = snapshot?.typing ? 'Павел печатает…' : snapshot?.online ? 'В сети'
      : snapshot?.online === false ? 'Сейчас не в сети' : 'Мастерская сувениров';
    if (status.textContent !== label) status.textContent = label;
    status.toggleAttribute('data-online', !!snapshot?.online);
  }

  function updateComposer() {
    const text = quote.message(field.value);
    const tooLong = text.length > field.maxLength;
    const notice = [connectionWarning, photoNote, tooLong ? 'Сократите сообщение на ' + (text.length - field.maxLength) + ' симв.' : ''].filter(Boolean).join(' ');
    if (note.textContent !== notice) note.textContent = notice;
    submit.disabled = writing || verifySession || !session || !!draft || tooLong || (!text && !selectedPhoto);
    for (const button of questions) button.setAttribute('aria-pressed', String(field.value === button.dataset.question));
  }

  const active = () => dialog.open && !thread.hidden && !document.hidden;
  const path = (current: ChatSession) => '/api/chat/dialogs/' + encodeURIComponent(current.dialogId);

  function show() {
    const nearBottom = history.scrollHeight - history.clientHeight - history.scrollTop <= 24;
    const visible = [...messages];
    const local = !verifySession && draft && session?.dialogId === draft.dialogId ? draft : null;
    if (local && !visible.some(m => m.submissionId === local.submissionId)) {
      visible.push({ id: local.submissionId, submissionId: local.submissionId, role: 'client', text: local.text, status: 'sending' });
    }
    // Keep each existing bubble and its focused retry button when polling adds a reply.
    const rows = new Map(Array.from(rowsContainer.children, el => [(el as HTMLElement).dataset.key, el as HTMLElement]));
    visible.forEach((message, index) => {
      const key = message.submissionId || String(message.id);
      let row = rows.get(key);
      if (!row) {
        row = document.createElement('article');
        row.dataset.key = key;
        const author = document.createElement('strong');
        author.textContent = message.role === 'client' ? 'Вы' : 'Павел';
        const body = document.createElement('p');
        body.textContent = message.text;
        const state = document.createElement('small');
        row.append(author, body, state);
        if (message.photo && session) {
          const link = document.createElement('a');
          link.href = path(session) + '/photos/' + encodeURIComponent(String(message.id));
          link.target = '_blank';
          link.rel = 'noopener';
          link.setAttribute('aria-label', 'Открыть фотографию в новой вкладке');
          const image = document.createElement('img');
          image.alt = message.role === 'client' ? 'Фото от посетителя' : 'Фото от Павла';
          image.loading = 'lazy';
          image.src = link.href;
          link.append(image);
          row.insertBefore(link, state);
        }
        row.dataset.role = message.role;
      }
      rows.delete(key);
      const pending = local?.submissionId === key;
      const status = pending ? draftStatus : message.role === 'client' ? labels[message.status] : '';
      const state = row.querySelector('small')!;
      if (state.textContent !== status) state.textContent = status;
      const retryable = pending || (message.status === 'failed' && !!message.retryToken);
      let retry = row.querySelector('button');
      if (retryable && !retry) {
        retry = document.createElement('button');
        retry.type = 'button';
        retry.textContent = 'Повторить';
        retry.dataset.submission = key;
        row.append(retry);
      }
      if (retry && !retryable) retry.remove();
      else if (retry) retry.disabled = writing;
      if (rowsContainer.children[index] !== row) rowsContainer.insertBefore(row, rowsContainer.children[index] ?? null);
    });
    for (const row of rows.values()) row.remove();
    if (nearBottom) history.scrollTop = history.scrollHeight;
    selection.hidden = !selectedPhoto;
    filename.textContent = selectedPhoto?.file.name ?? '';
    attach.disabled = writing || verifySession || !session;
    remove.disabled = writing;
    fallback.hidden = !connectionWarning && !visible.some(m => m.status === 'failed' || m.status === 'unknown');
    refreshButton.hidden = !connectionWarning || !!local;
    updateComposer();
  }

  function showUnread() {
    const tracked = readChatState();
    const unread = tracked && lastCount?.dialogId === tracked.dialogId ? Math.max(0, lastCount.replies - tracked.seen) : 0;
    badge.hidden = !unread;
    badge.textContent = unread ? String(unread) : '';
    const label = unread ? launchLabel + '. Непрочитанных ответов: ' + unread : launchLabel;
    launcher.setAttribute('aria-label', label);
    launcher.title = label;
  }

  function countReplies(dialogId: string, replies: number) {
    // An earlier background read can finish after a more recent open-panel history.
    lastCount = { dialogId, replies: Math.max(replies, lastCount?.dialogId === dialogId ? lastCount.replies : 0) };
    showUnread();
  }

  function schedule() {
    clearTimeout(timer);
    if (active()) {
      timer = window.setTimeout(sync, 3000);
      return;
    }
    const tracked = readChatState();
    if (!tracked) { showUnread(); return; }
    const remaining = tracked.expiresAt - Date.now();
    timer = window.setTimeout(wake, document.hidden ? remaining : Math.min(12000, remaining));
  }

  async function checkReplies() {
    const tracked = readChatState();
    showUnread();
    if (!tracked || document.hidden || dialog.open || checkingReplies) return;
    checkingReplies = true;
    try {
      const { replies } = await request<{ replies: number }>(path(tracked) + '/replies');
      if (readChatState()?.dialogId === tracked.dialogId && Number.isSafeInteger(replies) && replies >= 0) {
        countReplies(tracked.dialogId, replies);
      }
    } catch (error) {
      if (error instanceof HttpError && [403, 404, 410].includes(error.status)) forgetChat(tracked.dialogId);
    } finally {
      checkingReplies = false;
      if (!active()) schedule();
    }
  }

  function wake() {
    clearTimeout(timer);
    if (active()) void sync();
    else {
      schedule();
      void checkReplies();
    }
  }

  function reset() {
    clearTimeout(expiryTimer);
    if (session) forgetChat(session.dialogId);
    lastCount = null;
    showUnread();
    session = null;
    quote.clear();
    showPresence();
    selectedPhoto = null;
    photoNote = '';
    messages = [];
    draft = null;
    storeChatDraft(null);
    field.value = '';
    revision++;
    connectionWarning = '';
    show();
  }

  function expire() {
    reset();
    if (active()) void sync();
  }

  function acceptSession(current: ChatSession) {
    if (session && session.dialogId !== current.dialogId) {
      field.value = '';
      selectedPhoto = null;
      photoNote = '';
    }
    if (draft && (draft.dialogId !== current.dialogId || draft.expiresAt <= Date.now())) {
      draft = null;
      storeChatDraft(null);
    }
    const tracked = readChatState();
    if (tracked && tracked.dialogId !== current.dialogId) forgetChat(tracked.dialogId);
    session = { dialogId: current.dialogId, expiresAt: current.expiresAt };
    verifySession = false;
    clearTimeout(expiryTimer);
    expiryTimer = window.setTimeout(expire, Math.max(0, current.expiresAt - Date.now()));
  }

  function checkSessionAfter(error: unknown) {
    if (error instanceof HttpError && [403, 404, 410].includes(error.status)) {
      // An unavailable route can also return 404. Keep the pending UUID until the
      // session endpoint confirms whose conversation this is, or its TTL expires.
      verifySession = true;
      messages = [];
    }
  }

  async function sync() {
    clearTimeout(timer);
    if (!active() || reading || writing) return;
    reading = true;
    try {
      if (session && session.expiresAt <= Date.now()) reset();
      let snapshot: Snapshot | undefined;
      if (!session || verifySession) {
        const opened = await request<ChatSession & Partial<Snapshot>>('/api/chat/session', {});
        acceptSession(opened);
        if (opened.messages) snapshot = { ...opened, messages: opened.messages };
      }
      const current = session!;
      if (!active() && !snapshot) return;
      const version = revision;
      const history = snapshot ?? await request<Snapshot>(path(current));
      if (version !== revision || writing) return;
      showPresence(history);
      messages = history.messages;
      if (selectedPhoto && messages.some(m => m.photo && m.submissionId === selectedPhoto!.submissionId)) {
        selectedPhoto = null;
        photoNote = '';
      }
      if (draft && messages.some(m => m.submissionId === draft!.submissionId)) {
        draft = null;
        storeChatDraft(null);
      }
      connectionWarning = '';
      if (messages.length) {
        show();
        const replies = messages.filter(message => message.role === 'operator').length;
        rememberChat(current, active() ? replies : 0);
        countReplies(current.dialogId, replies);
      }
    } catch (error) {
      checkSessionAfter(error);
      showPresence();
      connectionWarning = 'Не удалось обновить переписку. Проверьте соединение.';
    } finally {
      reading = false;
      show();
      schedule();
    }
  }

  async function send(item: ChatDraft, retryToken?: string) {
    const current = session;
    if (!current || verifySession || item.dialogId !== current.dialogId || writing) return;
    if (current.expiresAt <= Date.now()) { expire(); return; }
    writing = true;
    rememberChat(current);
    revision++;
    clearTimeout(timer);
    connectionWarning = '';
    draft = item;
    storeChatDraft(item);
    draftStatus = labels.sending;
    show();
    try {
      const result = await request<{ status: Delivery; retryToken?: string }>(path(current), {
        submissionId: item.submissionId, text: item.text,
        ...(retryToken ? { retry: true, retryToken } : {}),
      });
      if (session !== current) return;
      const message: Message = { id: item.submissionId, submissionId: item.submissionId,
        role: 'client', text: item.text, status: result.status, retryToken: result.retryToken };
      const previous = messages.findIndex(m => m.submissionId === item.submissionId);
      if (previous < 0) messages.push(message);
      else messages[previous] = message;
      if (draft?.submissionId === item.submissionId) {
        draft = null;
        storeChatDraft(null);
      }
      return result.status === 'accepted';
    } catch (error) {
      if (current !== session) return;
      checkSessionAfter(error);
      const limited = error instanceof HttpError && error.status === 429;
      draftStatus = limited ? 'Достигнут лимит отправок' : 'Подтверждение не получено';
      connectionWarning = limited ? 'Достигнут лимит. Повторите через минуту.' : 'Нет подтверждения от сервера. Проверьте соединение.';
    } finally {
      writing = false;
      show();
      schedule();
    }
  }

  async function sendPhoto(photo: SelectedPhoto) {
    const current = session;
    if (!current || verifySession || current.dialogId !== photo.dialogId || writing || selectedPhoto !== photo) return;
    if (current.expiresAt <= Date.now()) { expire(); return; }
    writing = true;
    rememberChat(current);
    revision++;
    clearTimeout(timer);
    connectionWarning = '';
    photoNote = 'Отправляем фото…';
    show();
    try {
      await request(path(current) + '/photo', photo.file, photo.submissionId);
      if (session !== current) return;
      selectedPhoto = null;
      photoNote = '';
    } catch (error) {
      if (session !== current) return;
      checkSessionAfter(error);
      if (error instanceof HttpError && [400, 409, 413, 415, 422].includes(error.status)) {
        selectedPhoto = null;
        photoNote = 'Фото не принято. Выберите другое изображение JPG, PNG или WebP до 8 МБ.';
      } else if (error instanceof HttpError && error.status === 429) {
        photoNote = 'Достигнут лимит. Отправьте выбранное фото позже.';
      } else {
        photoNote = 'Получение фото не подтверждено. Можно повторить отправку.';
      }
    } finally {
      writing = false;
      show();
      schedule();
    }
    if (!selectedPhoto && !photoNote && active()) void sync();
  }

  attach.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file || !session || writing) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || !file.size || file.size > 8 * 1024 * 1024) {
      photoNote = 'Выберите изображение JPG, PNG или WebP до 8 МБ.';
    } else {
      selectedPhoto = { file, dialogId: session.dialogId, submissionId: crypto.randomUUID() };
      photoNote = '';
    }
    show();
  });
  remove.addEventListener('click', () => {
    selectedPhoto = null;
    photoNote = '';
    show();
    attach.focus();
  });
  history.addEventListener('click', event => {
    const id = (event.target as Element).closest<HTMLButtonElement>('button[data-submission]')?.dataset.submission;
    if (!id || !session) return;
    if (draft?.submissionId === id) { void send(draft); return; }
    const failed = messages.find(m => m.submissionId === id && m.status === 'failed');
    if (failed?.retryToken) void send({ ...session, submissionId: id, text: failed.text }, failed.retryToken);
  });
  refreshButton.addEventListener('click', sync);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!session || verifySession || draft || writing) return;
    if (session.expiresAt <= Date.now()) { expire(); return; }
    const text = quote.message(field.value);
    if (text.length > field.maxLength) return;
    const photo = selectedPhoto;
    if (text) {
      field.value = '';
      field.style.height = '';
      quote.clear();
      const accepted = await send({ ...session, submissionId: crypto.randomUUID(), text });
      if (!accepted) return;
    }
    if (photo) await sendPhoto(photo);
  });
  field.addEventListener('input', () => {
    field.style.height = '44px';
    field.style.height = Math.max(44, field.scrollHeight) + 'px';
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
  dialog.addEventListener('close', () => {
    quote.stop();
    showPresence();
    schedule();
  });
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('focus', wake);
  window.addEventListener('online', wake);
  window.addEventListener('pageshow', event => { if (event.persisted) wake(); });
  window.addEventListener('storage', event => {
    if (event.key !== chatReadKey && event.key !== null) return;
    const tracked = readChatState();
    showUnread();
    if (!active() && tracked && lastCount?.dialogId !== tracked.dialogId) void checkReplies();
    schedule();
  });
  if (!dialog.open) wake();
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

  return () => {
    quote.start();
    show();
    if (matchMedia('(pointer: fine)').matches) field.focus({ preventScroll: true });
    void sync();
  };
}

let open: (() => void) | undefined;
export function prepareChat() { open ??= bindChat(); }
export function openConversation() { prepareChat(); open!(); }
