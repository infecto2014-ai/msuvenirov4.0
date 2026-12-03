// Each product has one link. Move it to the nearest turn of the strip while
// it is offscreen, so crossing the seam needs no slide clones or focus changes.
export function loopShowcase(rail: HTMLElement) {
  const canvas = rail.querySelector<HTMLElement>('.showcase-canvas')!;
  let period = canvas.getBoundingClientRect().width;
  if (period <= rail.clientWidth || !('ResizeObserver' in window)) return;

  const items = Array.from(canvas.children, node => {
    const element = node as HTMLElement;
    return { element, center: (element.offsetLeft + element.offsetWidth / 2) / period, lap: 0 };
  });
  const middle = 2;
  const turns = 5;
  function placeItems() {
    const center = (rail.scrollLeft + rail.clientWidth / 2) / period;
    for (const item of items) {
      const lap = Math.round(center - item.center);
      if (lap === item.lap) continue;
      item.lap = lap;
      item.element.style.setProperty('--lap', String(lap));
    }
  }

  rail.dataset.loop = '';
  rail.scrollLeft = middle * period;
  placeItems();

  // Keep native touch momentum across seams. Restore the middle buffer only
  // after scrolling settles, at exactly the same point in the composition.
  let held = false;
  let idle = 0;
  function recenter() {
    const lap = Math.floor(rail.scrollLeft / period);
    if (lap === middle) return;
    rail.scrollLeft += (middle - lap) * period;
    placeItems();
  }
  function scheduleSettle() {
    window.clearTimeout(idle);
    idle = window.setTimeout(() => { if (!held) recenter(); }, 200);
  }
  rail.addEventListener('pointerdown', () => { held = true; });
  function release() {
    if (!held) return;
    held = false;
    scheduleSettle();
  }
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  rail.addEventListener('scroll', () => {
    // A long uninterrupted drag or wheel gesture can traverse several turns.
    if (rail.scrollLeft < period / 2 || rail.scrollLeft > (middle + 1.5) * period) recenter();
    placeItems();
    scheduleSettle();
  }, { passive: true });

  new ResizeObserver(() => {
    const nextPeriod = canvas.getBoundingClientRect().width / turns;
    if (!nextPeriod) return;
    const position = rail.scrollLeft / period;
    period = nextPeriod;
    rail.scrollLeft = position * period;
    placeItems();
  }).observe(rail);
}
