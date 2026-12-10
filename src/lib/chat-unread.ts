import type { ChatSession } from './chat-draft';

export const chatReadKey = 'workshop-chat-read-v1';
type ReadState = ChatSession & { seen: number };
let memory: ReadState | null = null;
let memoryOnly = false;

function save(state: ReadState | null) {
  memory = state;
  try {
    if (state) localStorage.setItem(chatReadKey, JSON.stringify(state));
    else localStorage.removeItem(chatReadKey);
    memoryOnly = false;
  } catch { memoryOnly = true; }
}

export function readChatState(): ReadState | null {
  try {
    if (!memoryOnly) {
      const raw = localStorage.getItem(chatReadKey);
      memory = raw ? JSON.parse(raw) : null;
    }
  } catch { /* Keep the in-memory state when storage is unavailable. */ }
  if (memory && (!Number.isFinite(memory.expiresAt) || memory.expiresAt <= Date.now() ||
      typeof memory.dialogId !== 'string' || !Number.isSafeInteger(memory.seen) || memory.seen < 0)) save(null);
  return memory;
}

export function rememberChat({ dialogId, expiresAt }: ChatSession, seen = 0) {
  if (expiresAt <= Date.now()) return;
  const previous = readChatState();
  if (previous?.dialogId === dialogId && previous.seen >= seen) return;
  save({ dialogId, expiresAt, seen });
}

export function forgetChat(dialogId: string) {
  if (readChatState()?.dialogId === dialogId) save(null);
}

// Fresh visitors keep both the chat module and its API off the page's network path.
export function watchExistingChat(load: () => Promise<void>) {
  async function check() {
    if (!readChatState()) return;
    try {
      await load();
      window.removeEventListener('storage', changed);
    } catch { /* A later storage change or opening the chat retries loading. */ }
  }
  function changed(event: StorageEvent) {
    if (event.key === chatReadKey) void check();
  }
  window.addEventListener('storage', changed);
  void check();
}
