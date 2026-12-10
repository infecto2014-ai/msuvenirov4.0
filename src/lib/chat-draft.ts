export type ChatSession = { dialogId: string; expiresAt: number };
export type ChatDraft = ChatSession & { submissionId: string; text: string };
const key = 'workshop-chat-pending-v1';

// Keep only the one pending question until the server can confirm what happened.
export function readChatDraft(): ChatDraft | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const draft: ChatDraft = JSON.parse(raw);
    if (Number.isFinite(draft.expiresAt) && draft.expiresAt > Date.now() &&
        typeof draft.text === 'string' && draft.text.length <= 1500 &&
        typeof draft.submissionId === 'string' && typeof draft.dialogId === 'string') return draft;
    sessionStorage.removeItem(key);
  } catch { /* Storage may be disabled. */ }
  return null;
}

export function storeChatDraft(draft: ChatDraft | null) {
  try {
    if (draft) sessionStorage.setItem(key, JSON.stringify(draft));
    else sessionStorage.removeItem(key);
  } catch { /* In this tab the in-memory draft still works. */ }
}

// A reloaded tab may stay on the site without ever reopening the panel.
export function pruneChatDraft() {
  const expiresAt = readChatDraft()?.expiresAt;
  if (expiresAt) window.setTimeout(readChatDraft, Math.max(0, expiresAt - Date.now()));
}
