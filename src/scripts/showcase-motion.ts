import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

const rail = document.querySelector<HTMLElement>('[data-showcase]');

if (rail) {
  gsap.registerPlugin(ScrollTrigger);

  const marks = rail.querySelectorAll<HTMLElement>('[data-print-mark]');
  const strokes = rail.querySelectorAll<HTMLElement>('[data-print-mark] > span');
  const pieces = rail.querySelectorAll<HTMLElement>('.piece');
  const layers = [...marks, ...pieces];
  const media = gsap.matchMedia();

  media.add('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)', () => {
    gsap.from(strokes, {
      opacity: 0,
      scale: 0.82,
      duration: 0.48,
      ease: 'power2.out',
      stagger: 0.045,
      scrollTrigger: { trigger: rail, start: 'clamp(top 90%)', once: true },
    });

    gsap.fromTo(layers, { y: 0 }, {
      y: (index) => index < marks.length ? 10 + (index % 3) * 7 : 4 + (index % 3) * 4,
      ease: 'none',
      scrollTrigger: {
        trigger: rail,
        start: 'clamp(top bottom)',
        end: 'clamp(bottom top)',
        scrub: 0.45,
      },
    });

    gsap.fromTo(layers, { x: 0 }, {
      x: (index) => index < marks.length ? 24 + (index % 3) * 10 : 6 + (index % 3) * 5,
      ease: 'none',
      scrollTrigger: { scroller: rail, horizontal: true, start: 0, end: 'max', scrub: 0.4 },
    });

  });
}
