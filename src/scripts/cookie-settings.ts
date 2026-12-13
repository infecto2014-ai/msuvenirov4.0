import { entrySource, ANALYTICS_EVENT, ANALYTICS_GOALS, goalForLink, type AnalyticsGoal } from '../lib/analytics';

const KEY = 'msuvenirov:analytics-consent:v3';
const MAX_AGE = 180 * 24 * 60 * 60 * 1000;
type Choice = 'on' | 'off';
type Decision = { choice: Choice; at: number };

const banner = document.querySelector<HTMLElement>('#cookie-settings')!;
const summary = banner.querySelector<HTMLElement>('[data-cookie-summary]')!;
const details = banner.querySelector<HTMLElement>('[data-cookie-details]')!;
const analytics = banner.querySelector<HTMLInputElement>('[data-cookie-analytics]')!;
const customize = banner.querySelector<HTMLButtonElement>('[data-cookie-customize]')!;
const { analyticsPage, analyticsFrame, analyticsCounter, productionOrigin } = banner.dataset;
const publicPage = analyticsPage ? new URL(analyticsPage) : null;
const isProduction = productionOrigin === location.origin;
const triggers = document.querySelectorAll<HTMLButtonElement>('[data-cookie-settings]');
let frame: HTMLIFrameElement | null = null;
let frameReady = false;
let pendingGoals: AnalyticsGoal[] = [];
let settingsTrigger: HTMLButtonElement | null = null;
let fallback: Decision | null = null;
let expiryTimer: number | undefined;

function readDecision(): Decision | null {
  try {
    const record = fallback ?? JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!record || !Number.isFinite(record.at) || record.at > Date.now() || Date.now() - record.at >= MAX_AGE) return null;
    return record.choice === 'on' || record.choice === 'off' ? record : null;
  } catch {
    return null;
  }
}

function clearLegacyMetrika() {
  try {
    const cookieNames = new Set([
      '_ym_metrika_enabled', '_ym_isad', '_ym_uid', '_ym_fa', '_ym_d', '_ym_ucs',
      '_ym_debug', '_ym_hostIndex', '_ym_sup_debug', '_ym_visorc', `_ym_visorc_${analyticsCounter}`,
    ]);
    for (const cookie of document.cookie.split(';')) {
      const name = cookie.split('=', 1)[0].trim();
      if (!cookieNames.has(name)) continue;
      document.cookie = `${name}=; Max-Age=0; Path=/`;
      document.cookie = `${name}=; Max-Age=0; Path=/; Domain=${location.hostname}`;
    }
    for (const key of [
      '_ym_hide_phones', '_ym_retryReqs', '_ym_uid',
      `_ym${analyticsCounter}_lastHit`, `_ym${analyticsCounter}_lsid`, `_ym${analyticsCounter}_reqNum`,
    ]) {
      localStorage.removeItem(key);
    }
    sessionStorage.removeItem('_ym_debugger_state');
    sessionStorage.removeItem('_ym_turbo_uid');
  } catch {
    // Browsers may deny storage access.
  }
}

function reconcile() {
  const decision = readDecision();
  window.clearTimeout(expiryTimer);
  if (decision) {
    expiryTimer = window.setTimeout(reconcile, Math.min(decision.at + MAX_AGE - Date.now() + 1, 2_147_483_647));
  } else {
    banner.hidden = false;
  }

  if (decision?.choice !== 'on') {
    frame?.remove();
    frame = null;
    frameReady = false;
    pendingGoals = [];
    if (isProduction) clearLegacyMetrika();
    return;
  }

  if (!isProduction || publicPage?.origin !== location.origin || !analyticsFrame || frame) return;
  const isolated = document.createElement('iframe');
  isolated.hidden = true;
  isolated.title = 'Статистика просмотров';
  isolated.setAttribute('sandbox', 'allow-scripts');
  isolated.referrerPolicy = 'no-referrer';
  isolated.src = analyticsFrame;
  isolated.addEventListener('load', () => {
    if (frame !== isolated || readDecision()?.choice !== 'on') return;
    // The sandboxed recipient has an opaque origin. It receives only a public canonical URL.
    isolated.contentWindow?.postMessage({
      type: 'analytics:view',
      page: publicPage.href,
      counter: Number(analyticsCounter),
      source: entrySource(new URL(location.href), document.referrer),
    }, '*');
    frameReady = true;
    for (const goal of pendingGoals) isolated.contentWindow?.postMessage({ type: 'analytics:goal', goal }, '*');
    pendingGoals = [];
  }, { once: true });
  frame = isolated;
  document.body.append(isolated);
}

function sendGoal(goal: unknown) {
  if (!ANALYTICS_GOALS.includes(goal as AnalyticsGoal) || !frame || readDecision()?.choice !== 'on') return;
  if (frameReady) frame.contentWindow?.postMessage({ type: 'analytics:goal', goal }, '*');
  else pendingGoals.push(goal as AnalyticsGoal);
}

window.addEventListener(ANALYTICS_EVENT, event => sendGoal((event as CustomEvent).detail));
// Document handlers open the order dialog and prevent the fallback tel: navigation first.
window.addEventListener('click', event => {
  if (event.defaultPrevented || !(event.target instanceof Element)) return;
  const link = event.target.closest('a[href]');
  if (link) sendGoal(goalForLink(link.getAttribute('href')!));
});

// Count the first meaningful interaction per tool and page, never its values.
const started = new Set<AnalyticsGoal>();
function startTool(event: Event) {
  if (!frame || !(event.target instanceof Element) || !event.isTrusted) return;
  const control = event.target.closest('button,input,select,textarea,canvas,[role="button"],[role="radio"]');
  if (!control || control.closest('dialog')) return;
  const goal = control.closest('#konstruktor') ? 'editor_start'
    : control.closest('#calc,#tshirt-calc,#hoodie-calc,.clothing-calculator') ? 'calc_start' : null;
  if (goal && !started.has(goal)) {
    started.add(goal);
    sendGoal(goal);
  }
}
document.addEventListener('click', startTool, true);
document.addEventListener('input', startTool, true);

function closeSettings() {
  banner.hidden = true;
  settingsTrigger?.focus();
  settingsTrigger = null;
}

function showSettings() {
  analytics.checked = readDecision()?.choice === 'on';
  banner.hidden = false;
  summary.hidden = true;
  details.hidden = false;
  analytics.focus();
}

function cancelSettings() {
  details.hidden = true;
  summary.hidden = false;
  if (settingsTrigger && readDecision()) {
    closeSettings();
  } else {
    settingsTrigger = null;
    customize.focus();
  }
}

function saveChoice(choice: Choice) {
  const decision = { choice, at: Date.now() };
  try {
    localStorage.setItem(KEY, JSON.stringify(decision));
    fallback = null;
  } catch {
    fallback = decision;
  }
  reconcile();
  closeSettings();
  details.hidden = true;
  summary.hidden = false;
}

for (const trigger of triggers) {
  trigger.setAttribute('aria-controls', banner.id);
  trigger.addEventListener('click', () => {
    settingsTrigger = trigger;
    showSettings();
  });
  trigger.hidden = false;
}

for (const button of banner.querySelectorAll<HTMLButtonElement>('[data-cookie-choice]')) {
  button.addEventListener('click', () => saveChoice(button.dataset.cookieChoice === 'on' ? 'on' : 'off'));
}

customize.addEventListener('click', showSettings);
banner.querySelector('[data-cookie-cancel]')!.addEventListener('click', cancelSettings);
banner.querySelector('[data-cookie-save]')!.addEventListener('click', () => saveChoice(analytics.checked ? 'on' : 'off'));
banner.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !details.hidden) cancelSettings();
});
window.addEventListener('storage', (event) => {
  if (event.key === KEY || event.key === null) {
    fallback = null;
    reconcile();
  }
});
document.addEventListener('focusin', (event) => {
  const target = event.target;
  if (banner.hidden || !(target instanceof HTMLElement) || !target.matches(':focus-visible') || banner.contains(target) || target.closest('dialog')) return;
  const covered = banner.getBoundingClientRect();
  const focus = target.getBoundingClientRect();
  if (focus.top < covered.bottom && focus.bottom > covered.top && focus.left < covered.right && focus.right > covered.left) {
    window.scrollBy({ top: focus.bottom - covered.top + 12, behavior: 'instant' });
  }
});
window.addEventListener('pageshow', reconcile);
document.addEventListener('visibilitychange', reconcile);
reconcile();
