export const ANALYTICS_GOALS = ['order_success', 'phone_click', 'telegram_click', 'max_click', 'calc_start', 'editor_start', 'estimate_add', 'estimate_repeat', 'estimate_share', 'order_open', 'order_start', 'order_submit', 'order_error'] as const;
export type AnalyticsGoal = typeof ANALYTICS_GOALS[number];
export const ANALYTICS_EVENT = 'msuvenirov:analytics-goal';

export function trackGoal(goal: AnalyticsGoal) {
  if (typeof window === 'undefined') return;
  try { window.dispatchEvent(new CustomEvent(ANALYTICS_EVENT, { detail: goal })); }
  catch { /* Analytics must not change the result of a saved order. */ }
}

export function goalForLink(href: string): AnalyticsGoal | null {
  try {
    const url = new URL(href, 'https://msuvenirov.ru');
    if (url.protocol === 'tel:') return 'phone_click';
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    if (url.hostname === 't.me') return 'telegram_click';
    if (url.hostname === 'max.ru') return 'max_click';
  } catch { /* Invalid links do not produce analytics events. */ }
  return null;
}

export const SOURCES = ['yandex', 'google', 'yandex_maps', '2gis', 'vk', 'telegram', 'max', 'avito', 'direct_ads', 'qr', 'share', 'other'] as const;
type Source = typeof SOURCES[number];

// Emit only a fixed label. Never forward a raw URL, ad identifier or arbitrary UTM value.
export function entrySource(current: URL, referrer: string): Source | undefined {
  const tag = current.searchParams.get('utm_source')?.toLowerCase();
  if (tag && SOURCES.includes(tag as Source)) return tag as Source;
  if (current.searchParams.has('yclid')) return 'direct_ads';
  const shared = current.pathname === '/smeta' && current.hash.startsWith('#v1.');
  if (!referrer) return shared ? 'share' : undefined;
  try {
    const ref = new URL(referrer);
    if (ref.origin === current.origin) return;
    if (shared) return 'share';
    const matches = (domain: string) => ref.hostname === domain || ref.hostname.endsWith('.' + domain);
    if (matches('yandex.ru') || matches('ya.ru') || matches('yandex.com'))
      return ref.pathname.startsWith('/maps') || matches('maps.yandex.ru') ? 'yandex_maps' : 'yandex';
    if (matches('google.com') || matches('google.ru')) return 'google';
    if (matches('2gis.ru')) return '2gis';
    if (matches('t.me') || matches('telegram.org')) return 'telegram';
    if (matches('vk.com') || matches('vk.ru')) return 'vk';
    if (matches('max.ru')) return 'max';
    if (matches('avito.ru')) return 'avito';
    return 'other';
  } catch { return; }
}
