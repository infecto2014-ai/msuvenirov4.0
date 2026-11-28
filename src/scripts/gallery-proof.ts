import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

export function exposeGallery(grid: HTMLElement) {
  gsap.registerPlugin(ScrollTrigger);
  gsap.matchMedia().add({
    desktop: '(min-width: 45rem)',
    mobile: '(max-width: 44.999rem)',
    motion: '(prefers-reduced-motion: no-preference)',
  }, ({ conditions }) => {
    if (!conditions?.motion) return;
    const tiles = Array.from(grid.querySelectorAll<HTMLElement>('.works-item'));
    const rowTops = [...new Set(tiles.map(tile => tile.offsetTop))].sort((a, b) => a - b);
    const proofs: HTMLElement[] = [];
    rowTops.forEach((top, index) => {
      const reverse = index % 2 === 1;
      const row = tiles.filter(tile => tile.offsetTop === top)
        .sort((a, b) => (a.offsetLeft - b.offsetLeft) * (reverse ? -1 : 1));
      const timeline = gsap.timeline({
        scrollTrigger: {
          trigger: row[0], start: 'clamp(top 88%)',
          end: conditions.mobile ? 'clamp(top 45%)' : 'clamp(top 30%)',
          scrub: true, invalidateOnRefresh: true,
        },
      });
      row.forEach((tile, column) => {
        const photo = tile.querySelector<HTMLImageElement>('.work-photo > img')!;
        const proof = tile.querySelector<HTMLElement>('.work-proof')!;
        const copy = photo.cloneNode(false) as HTMLImageElement;
        copy.alt = '';
        proof.toggleAttribute('data-reverse', reverse);
        proof.append(copy);
        proofs.push(proof);
        const delay = column * .28;
        timeline.fromTo(proof, { '--wipe': reverse ? '105%' : '-5%' }, {
          '--wipe': reverse ? '-5%' : '105%', ease: 'power1.inOut', duration: 1,
        }, delay);
        timeline.fromTo(photo, {
          scale: 1.12, xPercent: reverse ? 3 : -3, rotation: reverse ? 1 : -1,
        }, { scale: 1, xPercent: 0, rotation: 0, duration: 1.16, ease: 'power2.out' }, delay);
      });
    });
    return () => proofs.forEach(proof => proof.replaceChildren());
  });
}
