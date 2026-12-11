// Один палец перемещает фото, два — масштабируют вокруг середины жеста.
export function bindLetterGestures(preview, selectLetter, movePhoto) {
  const pointers = new Map();
  let active, start;

  function sample() {
    const [a, b = a] = pointers.values();
    return {
      point: {
        x: ((a.x + b.x) / 2 - active.rect.left) / active.rect.width,
        y: ((a.y + b.y) / 2 - active.rect.top) / active.rect.height,
      },
      distance: Math.hypot(a.x - b.x, a.y - b.y),
    };
  }
  function rebase() {
    start = { ...sample(), slot: { ...active.slot } };
  }
  preview.addEventListener('pointerdown', event => {
    if (event.button !== 0 || pointers.size >= 2) return;
    if (!pointers.size) {
      const target = event.target.closest('[data-letter-slot]');
      if (!target) return;
      const rect = target.getBoundingClientRect();
      const slot = selectLetter(Number(target.dataset.letterSlot));
      if (!slot || !rect.width || !rect.height) return;
      active = { slot, rect };
    }
    event.preventDefault();
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    preview.setPointerCapture(event.pointerId);
    preview.classList.add('is-positioning');
    rebase();
  });
  preview.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const now = sample();
    const scale = start.distance > 0 ? now.distance / start.distance : 1;
    movePhoto(start.slot, start.slot.zoom * scale, start.point, now.point);
  });
  function release(event) {
    if (!pointers.delete(event.pointerId)) return;
    if (pointers.size) rebase();
    else {
      active = start = null;
      preview.classList.remove('is-positioning');
    }
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) preview.addEventListener(type, release);
}
