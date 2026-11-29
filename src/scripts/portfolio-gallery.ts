import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

const gallery = document.querySelector<HTMLElement>('[data-portfolio]');
const grid = gallery?.querySelector<HTMLElement>('[data-pf-grid]');
const dialog = document.querySelector<HTMLDialogElement>('[data-pf-dialog]');

if (gallery && grid) {
  const cards = [...grid.querySelectorAll<HTMLElement>('[data-pf-work]')];
  const photos = cards.map(card => card.querySelector<HTMLAnchorElement>('[data-pf-photo]')!);
  const mode = gallery.querySelector<HTMLButtonElement>('[data-pf-mode]')!;
  const hint = gallery.querySelector<HTMLElement>('[data-pf-hint]')!;
  const counter = gallery.querySelector<HTMLElement>('[data-pf-progress]')!;
  const meter = gallery.querySelector<HTMLElement>('[data-pf-meter]')!;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let staticMode = false;
  let media: gsap.MatchMedia | undefined;
  let current = 0;
  let opener: HTMLAnchorElement | undefined;
  const pad = (n: number) => String(n).padStart(2, '0');

  function applyMode() {
    media?.revert();
    media = gsap.matchMedia();
    media.add({
      wide: '(min-width: 1025px)',
      compact: '(max-width: 1024px)',
      reduce: '(prefers-reduced-motion: reduce)',
    }, context => {
      const reduced = context.conditions!.reduce;
      mode.hidden = reduced;
      mode.textContent = staticMode ? 'Включить движение' : 'Обычная сетка';
      hint.textContent = 'Нажмите на фото, чтобы рассмотреть';
      if (reduced || staticMode) {
        counter.textContent = pad(1);
        return;
      }

      const columns = Array.from({ length: context.conditions!.wide ? 4 : 2 }, () => {
        const column = document.createElement('div');
        column.className = 'pf-column';
        return column;
      });
      cards.forEach((card, i) => columns[i % columns.length].append(card));
      grid!.replaceChildren(...columns);
      gallery!.setAttribute('data-animated', '');
      hint.textContent = 'Листайте — колонки движутся навстречу';

      const viewport = gallery!.querySelector<HTMLElement>('.pf-window')!;
      const overflow = (column: HTMLElement) => Math.max(0, column.scrollHeight - viewport.clientHeight);
      const distance = () => Math.max(1, ...columns.map(overflow));
      const measure = () => gallery!.style.setProperty('--pf-height', `${gallery!.querySelector<HTMLElement>('.pf-stage')!.offsetHeight + distance()}px`);
      measure();
      const timeline = gsap.timeline();
      columns.forEach((column, i) => {
        timeline.fromTo(column,
          { y: () => i % 2 ? -overflow(column) : 0 },
          { y: () => i % 2 ? 0 : -overflow(column), ease: 'none', duration: 1 }, 0);
      });
      const trigger = ScrollTrigger.create({
        trigger: gallery,
        start: 'top top',
        end: () => `+=${distance()}`,
        animation: timeline,
        scrub: .45,
        invalidateOnRefresh: true,
        onRefreshInit: measure,
        onUpdate: self => {
          counter.textContent = pad(Math.min(cards.length, 1 + Math.round(self.progress * (cards.length - 1))));
          meter.style.transform = `scaleX(${self.progress})`;
        },
      });
      // Keyboard browsing exposes every original card in normal document order.
      return () => {
        trigger.kill();
        timeline.revert();
        gallery!.removeAttribute('data-animated');
        gallery!.style.removeProperty('--pf-height');
        grid!.replaceChildren(...cards);
        meter.style.removeProperty('transform');
      };
    });
  }

  mode.addEventListener('click', () => {
    const top = gallery.getBoundingClientRect().top + scrollY;
    staticMode = !staticMode;
    applyMode();
    scrollTo({ top, behavior: 'instant' });
    ScrollTrigger.refresh();
  });
  grid.addEventListener('focusin', event => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('[data-pf-photo]');
    if (!link?.matches(':focus-visible') || !gallery.hasAttribute('data-animated')) return;
    staticMode = true;
    applyMode();
    link.focus({ preventScroll: true });
    link.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  });
  void document.fonts.ready.then(applyMode);

  if (dialog && typeof dialog.showModal === 'function') {
    const full = dialog.querySelector<HTMLImageElement>('[data-pf-full]')!;
    const title = dialog.querySelector<HTMLElement>('#pf-photo-title')!;
    const tech = dialog.querySelector<HTMLElement>('[data-pf-tech]')!;
    const photoCount = dialog.querySelector<HTMLElement>('[data-pf-dialog-count]')!;
    const announcement = dialog.querySelector<HTMLElement>('[data-pf-announcement]')!;

    const showPhoto = (index: number) => {
      current = (index + photos.length) % photos.length;
      const link = photos[current];
      const thumb = link.querySelector('img')!;
      full.src = link.href;
      full.alt = thumb.alt;
      full.width = thumb.width;
      full.height = thumb.height;
      title.textContent = link.dataset.title!;
      tech.textContent = link.dataset.tech!;
      photoCount.textContent = `${pad(current + 1)} / ${pad(photos.length)}`;
      announcement.textContent = `Работа ${current + 1} из ${photos.length}. ${link.dataset.title}`;
      // The thumbnail remains visible while a full photograph loads.
      full.style.backgroundImage = `url("${thumb.currentSrc || thumb.src}")`;
      full.style.backgroundSize = 'contain';
      full.style.backgroundPosition = 'center';
      full.style.backgroundRepeat = 'no-repeat';
      if (!reduce.matches) gsap.fromTo(full, { autoAlpha: .65 }, { autoAlpha: 1, duration: .2, overwrite: true });
    };

    photos.forEach(link => link.setAttribute('aria-haspopup', 'dialog'));
    grid.addEventListener('click', event => {
      const link = (event.target as Element).closest<HTMLAnchorElement>('[data-pf-photo]');
      if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      opener = link;
      showPhoto(Number(link.dataset.index));
      dialog.showModal();
    });
    dialog.querySelector('[data-pf-prev]')!.addEventListener('click', () => showPhoto(current - 1));
    dialog.querySelector('[data-pf-next]')!.addEventListener('click', () => showPhoto(current + 1));
    dialog.addEventListener('keydown', event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      showPhoto(current + (event.key === 'ArrowRight' ? 1 : -1));
    });
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener('close', () => {
      gsap.killTweensOf(full);
      gsap.set(full, { clearProps: 'opacity,visibility' });
      opener?.focus({ preventScroll: true });
    });
    // Horizontal swipes navigate photos without blocking native vertical gestures.
    let touch: { x: number; y: number } | undefined;
    full.addEventListener('touchstart', event => {
      if (event.touches.length !== 1) { touch = undefined; return; }
      touch = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    }, { passive: true });
    full.addEventListener('touchend', event => {
      if (!touch || !event.changedTouches.length) return;
      const dx = event.changedTouches[0].clientX - touch.x;
      const dy = event.changedTouches[0].clientY - touch.y;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) showPhoto(current + (dx < 0 ? 1 : -1));
      touch = undefined;
    }, { passive: true });
    full.addEventListener('touchcancel', () => { touch = undefined; });
  }
}
