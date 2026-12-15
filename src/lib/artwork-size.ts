const cmPerInch = 2.54;
const targetDpi = 300;

export function printWidth(value: string) {
  const clean = value.trim().replace(',', '.');
  if (!/^\d{1,3}(?:\.\d)?$/.test(clean)) return;
  const width = Number(clean);
  if (width > 0 && width <= 100) return width;
}

/** Maximum edge of the print, rounded down to the nearest millimetre. */
export const printLimitAt300Dpi = (pixels: number) => Math.floor(pixels * 254 / (targetDpi * 10)) / 10;

export function inspectSize(pxWidth: number, pxHeight: number, cmWidth: number) {
  if (![pxWidth, pxHeight].every(n => Number.isSafeInteger(n) && n > 0) ||
    !Number.isFinite(cmWidth) || cmWidth <= 0 || cmWidth > 100) return;

  // Match the rounded DPI and the verdict thresholds in the layout editor.
  const dpi = Math.round(pxWidth * cmPerInch / cmWidth + 1e-8);
  const level = dpi >= 250 ? 'ok' : dpi >= 150 ? 'mid' : 'low';
  return {
    height: pxHeight * cmWidth / pxWidth,
    dpi,
    level,
  } as const;
}
