export interface PriceTarget {
  href?: string;
  qty?: number;
  min?: number;
  max?: number;
  runs?: number[];
  label: string;
  unit: string;
}

export interface PriceRateTargets {
  title: string;
  primary: PriceTarget;
  variants: { label: string; target: PriceTarget }[];
}

export function priceQuantity(value: number) {
  return Number.isSafeInteger(value) && value > 0 && value <= 1_000_000 ? value : undefined;
}

export function priceCalcUrl(href: string, category: string, product: string, options: Record<string, string | string[]> = {}, qty?: number) {
  const target = new URL(href, 'https://price.local');
  target.searchParams.set('calc', category + ':' + product);
  if (qty !== undefined) target.searchParams.set('qty', String(qty));
  for (const [key, value] of Object.entries(options)) {
    if (key === 'extras' && Array.isArray(value)) {
      for (const extra of value) target.searchParams.append('extra', extra);
    } else if (typeof value === 'string') {
      target.searchParams.set(key, value);
    }
  }
  return target.pathname + target.search + target.hash;
}

export function priceDestination(target: PriceTarget, qty: number | undefined, phone: string) {
  const run = qty ?? target.qty;
  if (target.href && (run === undefined ||
    (run >= (target.min ?? 1) && run <= (target.max ?? Infinity) && (!target.runs || target.runs.includes(run))))) {
    const url = new URL(target.href, 'https://price.local');
    if (run !== undefined) url.searchParams.set('qty', String(run));
    return { href: url.pathname + url.search + url.hash, order: undefined };
  }
  return { href: phone, order: run === undefined ? '' : `${target.label} · ${run} ${target.unit}` };
}
