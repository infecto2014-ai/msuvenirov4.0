export const ANALYTICS_GOALS = ['order_success', 'phone_click', 'telegram_click', 'max_click'] as const;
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
