import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

const rail = document.querySelector<HTMLElement>('[data-showcase]');
if (rail) {
  gsap.registerPlugin(ScrollTrigger);
  gsap.matchMedia().add({
    motion: '(prefers-reduced-motion: no-preference)',
    compact: '(max-width: 45rem), (pointer: coarse)',
  }, ({ conditions }) => {
    if (!conditions?.motion) return;
    const compact = conditions.compact;
    const pieces = Array.from(rail.querySelectorAll<HTMLElement>('.piece'));
    const marks = rail.querySelectorAll('[data-print-mark] > span');
    const timeline = gsap.timeline({
      scrollTrigger: {
        trigger: rail, start: 'clamp(top 96%)', end: 'clamp(top 27%)',
        scrub: .22, invalidateOnRefresh: true,
      },
    });

    // Gather each tableful of products around a common registration point.
    pieces.forEach((piece, index) => {
      const position = (axis: 'x' | 'y') => {
        const unit = piece.offsetWidth / Number(piece.style.getPropertyValue('--w'));
        const center = axis === 'x'
          ? (piece.offsetLeft + piece.offsetWidth / 2) / unit
          : (piece.offsetTop + piece.offsetHeight / 2) / unit;
        const stack = axis === 'x' ? Math.floor(center / 80) * 80 + 35 : 31;
        return (stack - center) * unit * (compact ? .52 : .85);
      };
      timeline.from(piece, {
        x: () => position('x'), y: () => position('y'),
        rotation: (index % 2 ? -19 : 16) * (compact ? .6 : 1), scale: compact ? .85 : .76,
        duration: .78, ease: 'power2.inOut',
      }, (index % 3) * .055);
    });
    gsap.to(rail.querySelectorAll('[data-print-mark]'), {
      x: (index) => (index % 3 + 1) * (compact ? 12 : 24),
      ease: 'none',
      scrollTrigger: { scroller: rail, horizontal: true, start: 0, end: 'max', scrub: .2 },
    });
    timeline.from(marks, {
      scale: 2, rotation: -45, opacity: 0, stagger: .012,
      duration: .35, ease: 'power2.out',
    }, .43);
  });
}
