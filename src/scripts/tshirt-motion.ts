import '@/styles/tshirt-motion.css';

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const calc = document.querySelector('.shirt-calc');
for (const [selector, effect] of [
  ['.tc-title', 'headline'], ['.tc-model', 'line'], ['.tc-preview', 'preview'],
  ['.tc-prints-head', 'line'], ['.tc-result', 'row'],
]) {
  calc?.querySelector(selector)?.setAttribute('data-shirt-arrival', effect);
}

const arrivals = [...document.querySelectorAll<Element>('[data-shirt-arrival]')];
let observer: IntersectionObserver | undefined;
let height = 0;

function settle(target: Element) {
  target.setAttribute('data-shirt-state', 'done');
  observer?.unobserve(target);
}

function observe() {
  observer?.disconnect();
  height = window.innerHeight;
  if (reduceMotion.matches || !('IntersectionObserver' in window)) {
    arrivals.forEach(settle);
    return;
  }

  observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const target = entry.target;
      observer?.unobserve(target);
      // On a long jump or deep link the reader needs the final frame immediately.
      if (entry.boundingClientRect.top < height * .06 || target.matches(':focus-within')) {
        settle(target);
      } else {
        target.setAttribute('data-shirt-state', 'playing');
      }
    }
  }, { rootMargin: `0px 0px -${Math.round(height * .20)}px 0px` });

  for (const target of arrivals) {
    if (target.getAttribute('data-shirt-state') === 'done' ||
        target.getAttribute('data-shirt-state') === 'playing') continue;
    if (scrollY > 0 && target.getClientRects().length && target.getBoundingClientRect().top < height * .8) {
      settle(target);
    } else {
      target.setAttribute('data-shirt-state', 'waiting');
      observer.observe(target);
    }
  }
}

observe();
window.addEventListener('resize', () => { if (innerHeight !== height) observe(); });
reduceMotion.addEventListener('change', observe);
document.addEventListener('animationend', event => {
  if (event.animationName === 'shirt-arrive' && event.target instanceof Element) settle(event.target);
});
for (const event of ['focusin', 'pointerdown']) {
  document.addEventListener(event, ({ target }) => {
    if (target instanceof Element) {
      const arrival = target.closest('[data-shirt-arrival]');
      if (arrival) settle(arrival);
    }
  }, true);
}
