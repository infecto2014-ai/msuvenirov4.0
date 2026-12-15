export const sheet = { w: 280, h: 380 };
export type Box = { x: number; y: number; w: number; h: number };

type Packing = { count: number } & (
  | { kind: 'grid'; columns: number; rows: number; w: number; h: number }
  | { kind: 'pinwheel' }
  | { kind: 'split'; along: 'x' | 'y'; offset: number; first: Packing; second: Packing }
);

export function layout(width: number, height: number, gap: number, run: number) {
  if (![width, height, gap, run].every(Number.isSafeInteger) ||
    Math.min(width, height) < 10 || Math.max(width, height) > sheet.h ||
    gap < 0 || gap > 30 || run < 1 || run > 100_000) return;

  // Pack rectangles with the gap included, and allow the trailing gap beyond each sheet edge.
  const partW = width + gap;
  const partH = height + gap;
  const minSide = Math.min(partW, partH);
  const maxSide = Math.max(partW, partH);
  const pinwheelSide = partW + partH;
  const limit = sheet.h + gap;
  const area = partW * partH;

  // Every occupied span in these layouts is a sum of the two padded sides.
  const reachable = new Uint8Array(limit + 1);
  reachable[0] = 1;
  const fittingSpan: number[] = [];
  for (let span = 0, last = 0; span <= limit; span++) {
    if (reachable[span]) {
      last = span;
      reachable[span + partW] = 1;
      reachable[span + partH] = 1;
    }
    fittingSpan.push(last);
  }

  const cache = new Map<number, Packing>();
  const grid = (w: number, h: number, boxW: number, boxH: number): Packing => {
    const columns = Math.floor(w / boxW);
    const rows = Math.floor(h / boxH);
    return { kind: 'grid', w: boxW, h: boxH, count: columns * rows, columns, rows };
  };

  function pack(w: number, h: number): Packing {
    w = fittingSpan[w];
    h = fittingSpan[h];
    const key = w * (limit + 1) + h;
    const cached = cache.get(key);
    if (cached) return cached;

    let best = grid(w, h, partW, partH);
    const rotated = grid(w, h, partH, partW);
    if (rotated.count > best.count) best = rotated;
    if (pinwheelSide <= Math.min(w, h) && best.count < 4) best = { kind: 'pinwheel', count: 4 };
    const upperBound = Math.floor(w * h / area);

    function trySplit(along: 'x' | 'y', cut: number) {
      const across = along === 'x';
      const span = across ? w : h;
      if (span - cut < minSide) return;
      const rest = fittingSpan[span - cut];
      const other = across ? h : w;
      if (Math.floor(cut * other / area) + Math.floor(rest * other / area) <= best.count) return;
      const first = across ? pack(cut, h) : pack(w, cut);
      if (first.count + Math.floor(rest * other / area) <= best.count) return;
      const second = across ? pack(rest, h) : pack(w, rest);
      const count = first.count + second.count;
      if (count > best.count) best = { kind: 'split', along, offset: cut, count, first, second };
    }

    if (best.count && best.count < upperBound && minSide !== maxSide) {
      // A square can hold four prints around a gap, leaving strips for more prints.
      if (w >= pinwheelSide) trySplit('y', pinwheelSide);
      if (best.count < upperBound && h >= pinwheelSide) trySplit('x', pinwheelSide);
      for (const cut of [partH, partW]) {
        if (best.count >= upperBound) break;
        trySplit('y', cut);
        if (best.count < upperBound) trySplit('x', cut);
      }
    }

    cache.set(key, best);
    return best;
  }

  const packing = pack(sheet.w + gap, sheet.h + gap);
  if (!packing.count) return;

  const boxes: Box[] = [];
  const addBox = (x: number, y: number, w: number, h: number) => boxes.push({ x, y, w: w - gap, h: h - gap });
  function place(pattern: Packing, x: number, y: number) {
    if (pattern.kind === 'split') {
      place(pattern.first, x, y);
      place(pattern.second, x + (pattern.along === 'x' ? pattern.offset : 0), y + (pattern.along === 'y' ? pattern.offset : 0));
    } else if (pattern.kind === 'pinwheel') {
      addBox(x, y, maxSide, minSide);
      addBox(x + maxSide, y, minSide, maxSide);
      addBox(x + minSide, y + maxSide, maxSide, minSide);
      addBox(x, y + minSide, minSide, maxSide);
    } else {
      for (let row = 0; row < pattern.rows; row++) {
        for (let column = 0; column < pattern.columns; column++) {
          addBox(x + column * pattern.w, y + row * pattern.h, pattern.w, pattern.h);
        }
      }
    }
  }

  place(packing, 0, 0);
  const sheets = Math.ceil(run / boxes.length);
  return { boxes, sheets, last: run - (sheets - 1) * boxes.length };
}

export function printMm(value: string) {
  const match = /^(\d{1,2})(?:[,.](\d))?$/.exec(value.trim());
  return match ? 10 * Number(match[1]) + Number(match[2] ?? 0) : NaN;
}
