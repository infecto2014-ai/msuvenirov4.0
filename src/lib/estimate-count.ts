// Light-weight view of the estimate for the header badge: no pricing import (it would put a 40 KB chunk on every page).
// The storage key and event name live here so estimate.ts and the badge cannot drift apart.
export const ESTIMATE_KEY = 'msuvenirov:estimate:v1';
export const ESTIMATE_EVENT = 'estimate:change';
/** estimate.ts keeps at most this many lines */
export const ESTIMATE_MAX_LINES = 30;

type StoredRow = {
  design?: unknown;
  title?: string;
  details?: string;
  calc?: { cat?: string; product?: string; sel?: { options?: Record<string, unknown> } };
};

/** Old estimates may contain withdrawn card products or just a title and description. */
export function savedCard(row: StoredRow): { variant: 's1' | 's2' } | 'retired' | undefined {
  const calc = row.calc;
  if (calc?.product === 'gloss-cards') return 'retired';
  const cardTitle = /визит(?:к|ок|н)/i.test(row.title ?? '');
  if (calc?.cat !== 'cards' && calc?.product !== 'business-cards' && !(cardTitle && (!calc || calc.cat === 'flyers'))) return;
  if (calc && (calc.cat !== 'cards' || calc.product !== 'business-cards')) return 'retired';
  const options = calc?.sel?.options ?? {};
  const text = [row.title, row.details].join(' ');
  if (options.foil !== undefined || /глянц|фольг|тиснени/i.test(text)) return 'retired';
  const matte = options.paper === undefined ? /(?:^|[^а-яё])матов/i.test(text) : options.paper === 'matte';
  if (!matte || (!calc && !/90\s*[×хx]\s*50/i.test(text))) return 'retired';
  const variant = options.variant ?? (/двусторон|двухсторон|4\s*\+\s*4/i.test(text) ? 's2' :
    /односторон|4\s*\+\s*0/i.test(text) ? 's1' : undefined);
  return variant === 's1' || variant === 's2' ? { variant } : 'retired';
}

/** For text-only rows, match the exact former catalogue titles; a custom design can have any title. */
export function retiredItemKind(row: StoredRow): 'gift' | 'card' | undefined {
  const { calc } = row;
  // Without a variant the former default was the withdrawn 10 × 10 cm square.
  if (calc?.cat === 'gifts' && calc.product === 'stone' &&
      !['square-200x200', 'semicircle-200x200', 'rect-200x300'].includes(String(calc.sel?.options?.variant))) return 'gift';
  if (calc?.cat === 'gifts' && (calc.product === 'medal' || calc.product === 'car-sticker')) return 'gift';
  if (!calc && !row.design && typeof row.title === 'string' && /^(медаль|наклейка на авто)$/i.test(row.title.trim())) return 'gift';
  if (savedCard(row) === 'retired') return 'card';
}

/** Number of lines in a stored estimate; same validity rules as estimate.ts read(): an array of objects with a string id. */
export const countStored = (raw: string | null): number => {
  try {
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return 0;
    return parsed.filter((i) => !!i && typeof i === 'object' && typeof i.id === 'string' && !retiredItemKind(i)).slice(0, ESTIMATE_MAX_LINES).length;
  } catch {
    return 0;
  }
};

/** «позиция / позиции / позиций» for n */
export const pluralLines = (n: number): string => {
  const m100 = n % 100;
  const m10 = n % 10;
  if (m100 >= 11 && m100 <= 14) return 'позиций';
  if (m10 === 1) return 'позиция';
  if (m10 >= 2 && m10 <= 4) return 'позиции';
  return 'позиций';
};

/** accessible name of a «Заявка» button; `base` is its visible text */
export const orderLabel = (n: number, base = 'Заявка'): string => (n > 0 ? `${base}, в смете ${n} ${pluralLines(n)}` : base);
