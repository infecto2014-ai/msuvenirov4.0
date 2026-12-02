import { gsap } from 'gsap';

const selector = '[data-page-motion]';
const preference = matchMedia('(prefers-reduced-motion: reduce)');
const narrowScreen = matchMedia('(max-width: 45rem)');
for (const [query, effect] of [
  ['.tc-model', 'text'], ['.tc-preview', 'section'], ['.tc-result', 'row'],
  ['.sc-visual', 'section'], ['.sc-result', 'row'],
]) document.querySelectorAll<HTMLElement>(`.catalog-calculator ${query}`).forEach(target => {
  target.dataset.pageMotion = effect;
});
const targets = [...document.querySelectorAll<HTMLElement>(selector)];
const photos = targets.filter(target => target.dataset.pageMotion === 'photo');
const arrivals = targets.filter(target => target.dataset.pageMotion !== 'photo');
const settledByInteraction = new WeakSet<HTMLElement>();
const start = .78;
let observer: IntersectionObserver | undefined;
let frame = 0;

function finish(target: HTMLElement) {
  if (['cinema', 'mask', 'quote'].includes(target.dataset.pageMotion ?? '')) {
    gsap.killTweensOf([target, ...target.children]);
    gsap.set([target, ...target.children], { clearProps: 'opacity,transform,clipPath' });
  }
  target.dataset.pageMotionState = 'done';
  target.style.removeProperty('--page-photo-saturation');
  observer?.unobserve(target);
}

function play(target: HTMLElement, top: number) {
  if (top < innerHeight * .08 || target.matches(':focus-within')) {
    finish(target);
    return;
  }
  observer?.unobserve(target);
  target.dataset.pageMotionState = 'playing';
  const effect = target.dataset.pageMotion;
  if (effect === 'cinema' || effect === 'mask') {
    gsap.fromTo(target,
      { clipPath: effect === 'cinema' ? 'inset(0 0 15% 0)' : 'inset(8% 0 10% 0)', scale: 1.045, opacity: .86 },
      { clipPath: 'inset(0 0 0 0)', scale: 1, opacity: 1, duration: 1.3, ease: 'power3.out', onComplete: () => finish(target) });
  } else if (effect === 'quote') {
    gsap.fromTo(target.children, { y: 18, opacity: .4 },
      { y: 0, opacity: 1, duration: 1.1, stagger: .14, ease: 'power3.out', onComplete: () => finish(target) });
  }
}

function updateScrollEffects() {
  frame = 0;
  if (preference.matches || !observer) return;

  const height = innerHeight;
  const scrollBottom = document.documentElement.scrollHeight - scrollY - height;
  const atEnd = scrollBottom <= 2;
  const photoEnd = narrowScreen.matches ? .14 : .10;
  const photoBounds = photos
    .filter(photo => !settledByInteraction.has(photo))
    .map(photo => ({ photo, bounds: photo.getBoundingClientRect() }));

  // Reveal the last visible elements when there is no more room to scroll.
  if (atEnd) {
    const visible = arrivals
      .filter(target => target.dataset.pageMotionState === 'waiting' && target.getClientRects().length)
      .map(target => ({ target, bounds: target.getBoundingClientRect() }))
      .filter(({ bounds }) => bounds.bottom > 0 && bounds.top < height);
    for (const { target, bounds } of visible) play(target, bounds.top);
  }

  for (const { photo, bounds } of photoBounds) {
    if (!bounds.height || bounds.top > height) continue;
    const progress = atEnd ? 1 : Math.min(1, Math.max(0, (start - bounds.top / height) / (start - photoEnd)));
    photo.dataset.pageMotionState = 'scrubbing';
    photo.style.setProperty('--page-photo-saturation', `${.12 + .88 * progress}`);
  }
}

function scheduleScrollEffects() {
  if (observer && !frame) frame = requestAnimationFrame(updateScrollEffects);
}

function observeArrivals() {
  observer?.disconnect();
  observer = undefined;
  if (preference.matches || !('IntersectionObserver' in window)) {
    targets.forEach(finish);
    return;
  }

  const inset = Math.round(innerHeight * (1 - start));
  observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting, boundingClientRect } of entries) {
      if (isIntersecting && target instanceof HTMLElement && target.dataset.pageMotionState === 'waiting') {
        play(target, boundingClientRect.top);
      }
    }
  }, { rootMargin: `0px 0px -${inset}px 0px` });

  const restored = scrollY > 0;
  for (const target of arrivals) {
    if (target.dataset.pageMotionState === 'done' || target.dataset.pageMotionState === 'playing') continue;
    if (restored && target.getClientRects().length && target.getBoundingClientRect().top < innerHeight - inset) {
      finish(target);
    } else {
      target.dataset.pageMotionState = 'waiting';
      observer.observe(target);
    }
  }

  scheduleScrollEffects();
}

function revealInteractiveTargets(event: Event) {
  if (!(event.target instanceof Element)) return;
  let target = event.target.closest<HTMLElement>(selector);
  while (target) {
    settledByInteraction.add(target);
    finish(target);
    target = target.parentElement?.closest<HTMLElement>(selector) ?? null;
  }
}

if (targets.length) {
  observeArrivals();
  window.addEventListener('scroll', scheduleScrollEffects, { passive: true });
  window.addEventListener('resize', observeArrivals);
  window.addEventListener('pageshow', observeArrivals);
  window.addEventListener('load', scheduleScrollEffects);
  preference.addEventListener('change', observeArrivals);
  document.addEventListener('toggle', scheduleScrollEffects, true);
  document.addEventListener('focusin', revealInteractiveTargets);
  document.addEventListener('pointerdown', revealInteractiveTargets);
  document.addEventListener('animationend', event => {
    if (event.animationName === 'page-motion-arrive' && event.target instanceof HTMLElement) finish(event.target);
  });
}
