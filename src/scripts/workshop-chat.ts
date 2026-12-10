import { readChatDraft, storeChatDraft, type ChatDraft, type ChatSession } from '../lib/chat-draft';

type Delivery = 'sending' | 'accepted' | 'unknown' | 'failed';
type Message = {
  id: string | number;
  submissionId?: string;
  role: 'client' | 'operator';
  text: string;
  status: Delivery;
  retryToken?: string;
};

class HttpError extends Error {
  constructor(readonly status: number) { super(); }
}

async function request<T>(url: string, body?: object): Promise<T> {
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new HttpError(response.status);
  return response.json();
}

function bindChat() {
  const dialog = document.querySelector<HTMLDialogElement>('#workshop-chat')!;
  const labels: Record<Delivery, string> = {
    sending: 'Отправляем…', accepted: dialog.dataset.acceptedLabel!,
    unknown: 'Доставка не подтверждена', failed: 'Отправка отклонена',
  };
  const fallback = document.getElementById('workshop-chat-fallback')!;
  const thread = document.getElementById('workshop-chat-thread')!;
  const history = document.getElementById('workshop-chat-history')!;
  const note = document.getElementById('workshop-chat-note')!;
  const refreshButton = document.querySelector<HTMLButtonElement>('#workshop-chat-refresh')!;
  const form = document.querySelector<HTMLFormElement>('#workshop-chat-form')!;
  const field = document.querySelector<HTMLTextAreaElement>('#workshop-chat-text')!;
  const submit = form.querySelector<HTMLButtonElement>('[type="submit"]')!;
  let session: ChatSession | null = null;
  let verifySession = true;
  let messages: Message[] = [];
  let draft = readChatDraft();
  let writing = false;
  let reading = false;
  let revision = 0;
  let timer: number | undefined;
  let expiryTimer: number | undefined;
  let connectionWarning = '';
  let draftStatus = 'Подтверждение не получено';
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
    const rows = new Map(Array.from(history.children, el => [(el as HTMLElement).dataset.key, el as HTMLElement]));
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
      if (history.children[index] !== row) history.insertBefore(row, history.children[index] ?? null);
    });
    for (const row of rows.values()) row.remove();
    if (nearBottom) history.scrollTop = history.scrollHeight;
    if (note.textContent !== connectionWarning) note.textContent = connectionWarning;
    fallback.hidden = !connectionWarning && !visible.some(m => m.status === 'failed' || m.status === 'unknown');
    refreshButton.hidden = !connectionWarning || !!local;
    submit.disabled = writing || verifySession || !session || !!local;
  }

  function schedule() {
    clearTimeout(timer);
    if (active()) timer = window.setTimeout(sync, 3000);
  }

  function reset() {
    clearTimeout(expiryTimer);
    session = null;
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
    if (session && session.dialogId !== current.dialogId) field.value = '';
    if (draft && (draft.dialogId !== current.dialogId || draft.expiresAt <= Date.now())) {
      draft = null;
      storeChatDraft(null);
    }
    session = current;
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
      if (!session || verifySession) acceptSession(await request<ChatSession>('/api/chat/session', {}));
      const current = session!;
      if (!active()) return;
      const version = revision;
      const result = await request<{ messages: Message[] }>(path(current));
      if (version !== revision || writing) return;
      messages = result.messages;
      if (draft && messages.some(m => m.submissionId === draft!.submissionId)) {
        draft = null;
        storeChatDraft(null);
      }
      connectionWarning = '';
    } catch (error) {
      checkSessionAfter(error);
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

  history.addEventListener('click', event => {
    const id = (event.target as Element).closest<HTMLButtonElement>('button[data-submission]')?.dataset.submission;
    if (!id || !session) return;
    if (draft?.submissionId === id) { void send(draft); return; }
    const failed = messages.find(m => m.submissionId === id && m.status === 'failed');
    if (failed?.retryToken) void send({ ...session, submissionId: id, text: failed.text }, failed.retryToken);
  });
  refreshButton.addEventListener('click', sync);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const text = field.value.trim();
    if (!text) {
      field.setCustomValidity('Введите вопрос.');
      field.reportValidity();
      return;
    }
    if (!session || draft || writing) return;
    const item = { ...session, submissionId: crypto.randomUUID(), text };
    field.value = '';
    void send(item);
  });
  field.addEventListener('input', () => field.setCustomValidity(''));
  dialog.addEventListener('close', () => clearTimeout(timer));
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('focus', sync);
  window.addEventListener('online', sync);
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
    show();
    field.focus({ preventScroll: true });
    void sync();
  };
}

let open: (() => void) | undefined;
export function prepareChat() { open ??= bindChat(); }
export function openConversation() { prepareChat(); open!(); }
