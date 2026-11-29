import { gsap } from 'gsap';

// Keep the type and image on separate timelines. An image arrives only when its own frame is visible.
const media = gsap.matchMedia();
media.add('(prefers-reduced-motion: no-preference)', () => {
  if (!('IntersectionObserver' in window)) return;
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting || !(entry.target instanceof HTMLElement)) continue;
      const frame = entry.target;
      observer.unobserve(frame);
      const photo = frame.querySelector('img');
      if (!photo) continue;
      const mobile = window.matchMedia('(max-width: 44rem)').matches;
      const distance = mobile ? 10 : 22;
      const poses: Record<string, gsap.TweenVars> = {
        mugs: { x: -distance, scale: 1.07 },
        badges: { rotation: -3, scale: 1.12, transformOrigin: '55% 60%' },
        stickers: { rotation: 2.5, y: distance, scale: 1.12, transformOrigin: '15% 80%' },
        calendars: { rotationX: -8, y: distance, scale: 1.08, transformPerspective: 900, transformOrigin: '50% 0%' },
      };
      gsap.fromTo(photo, poses[frame.dataset.objectArrival ?? 'mugs'], {
        x: 0, y: 0, rotation: 0, rotationX: 0, scale: 1, duration: 1.45, ease: 'power3.out',
        clearProps: 'transform,transformOrigin', onStart: () => { frame.dataset.arrivalState = 'playing'; },
        onComplete: () => { frame.dataset.arrivalState = 'done'; },
      });
    }
  }, { rootMargin: '0px 0px -12% 0px' });
  document.querySelectorAll<HTMLElement>('[data-object-arrival]').forEach(el => observer.observe(el));
  return () => {
    observer.disconnect();
    const photos = document.querySelectorAll('[data-object-arrival] img');
    gsap.killTweensOf(photos);
    gsap.set(photos,{clearProps:'transform,transformOrigin'});
  };
});
