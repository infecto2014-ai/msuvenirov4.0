import gsap from 'gsap';

const root = document.querySelector<HTMLElement>('[data-review-gallery]');
if (root) initGallery(root);

function initGallery(gallery: HTMLElement) {
  const grid = gallery.querySelector<HTMLElement>('.rg-grid')!;
  const stage = gallery.querySelector<HTMLElement>('.rg-stage')!;
  const viewport = gallery.querySelector<HTMLElement>('.rg-window')!;
  const mode = gallery.querySelector<HTMLButtonElement>('.rg-mode')!;
  const hint = gallery.querySelector<HTMLElement>('[data-rg-hint]')!;
  const meter = gallery.querySelector<HTMLElement>('.rg-meter span')!;
  const cards = [...grid.querySelectorAll<HTMLElement>('.rg-card')];
  const wide = matchMedia('(min-width: 1025px)');
  const tablet = matchMedia('(min-width: 640px) and (min-height: 540px)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = false;
  let columns: HTMLElement[] = [];
  let travels: number[] = [];
  let distance = 1;
  let selected: HTMLElement | undefined;
  let reading: { column: HTMLElement; top: number; scroll: number; progress: number } | undefined;
  const playhead = { progress: 0 };
  const clamp = gsap.utils.clamp(0, 1);
  const progress = () => clamp(-gallery.getBoundingClientRect().top / distance);

  // Keep the opened review inside the window while the wider column reflows.
  // The reading offset fades out as the visitor continues down the gallery.
  function paint() {
    const offsets = travels.map((travel, i) => -travel * (i % 2 ? 1 - playhead.progress : playhead.progress));
    if (reading && selected) {
      const index = columns.indexOf(reading.column);
      if (index >= 0) {
        const top = Math.max(0, Math.min(reading.top, viewport.clientHeight - selected.offsetHeight));
        const anchor = -travels[index] * (index % 2 ? 1 - reading.progress : reading.progress);
        const weight = clamp(1 - Math.abs(scrollY - reading.scroll) / (viewport.clientHeight * .55));
        offsets[index] += (top - selected.offsetTop - anchor) * weight;
        offsets[index] = Math.min(0, Math.max(-travels[index], offsets[index]));
      }
    }
    columns.forEach((column, i) => { column.style.transform = `translateY(${offsets[i]}px)`; });
    meter.style.transform = `scaleX(${playhead.progress})`;
  }

  const follow = gsap.quickTo(playhead, 'progress', { duration: .36, ease: 'power2.out', onUpdate: paint });
  function measure() {
    if (!columns.length) return;
    if (selected && selected.offsetHeight > viewport.clientHeight) {
      paused = true;
      layout();
      selected.scrollIntoView({ block: 'start', behavior: 'instant' });
      return;
    }
    travels = columns.map(column => Math.max(0, column.offsetHeight - viewport.clientHeight));
    distance = Math.max(1, ...travels);
    gallery.style.setProperty('--rg-height', stage.offsetHeight + distance + 'px');
    paint();
  }
  const observer = new ResizeObserver(measure);
  function onScroll() { if (columns.length) follow(progress()); }

  function sizeColumns() {
    if (!columns.length) { grid.style.removeProperty('grid-template-columns'); return; }
    const tracks = columns.map(column => selected?.parentElement === column ? 'minmax(0, 1.85fr)' : 'minmax(0, 1fr)');
    grid.style.gridTemplateColumns = tracks.join(' ');
  }

  function layout() {
    observer.disconnect();
    follow.tween.pause();
    reading = undefined;
    if (columns.length) grid.replaceChildren(...cards);
    columns = [];
    const motion = !paused && !reduced.matches;
    gallery.toggleAttribute('data-motion', motion);
    const pinned = motion && tablet.matches;
    gallery.toggleAttribute('data-pinned', pinned);
    mode.hidden = reduced.matches;
    mode.textContent = paused ? 'Включить движение' : 'Без движения';
    hint.textContent = 'Нажмите на отзыв, чтобы раскрыть';
    if (pinned) {
      columns = Array.from({ length: wide.matches ? 4 : 2 }, () => {
        const col = document.createElement('div');
        col.className = 'rg-column';
        return col;
      });
      cards.forEach((card, i) => columns[i % columns.length].append(card));
      grid.replaceChildren(...columns);
      columns.forEach(col => observer.observe(col));
      observer.observe(viewport);
    } else {
      gallery.style.removeProperty('--rg-height');
    }
    sizeColumns();
    if (pinned) {
      measure();
      playhead.progress = progress();
      paint();
    }
  }

  function select(next?: HTMLElement) {
    reading = undefined;
    if (next && columns.length) {
      reading = { column: next.parentElement!, top: next.getBoundingClientRect().top - viewport.getBoundingClientRect().top, scroll: scrollY, progress: playhead.progress };
    }
    selected?.removeAttribute('data-open');
    selected?.querySelector('button')?.setAttribute('aria-expanded', 'false');
    selected = next;
    selected?.setAttribute('data-open', '');
    selected?.querySelector('button')?.setAttribute('aria-expanded', 'true');
    sizeColumns();
    measure();
  }

  cards.forEach(card => { card.querySelector<HTMLButtonElement>('button')!.hidden = false; });
  gallery.setAttribute('data-ready', '');
  grid.addEventListener('click', event => {
    const button = (event.target as HTMLElement).closest('.rg-toggle');
    if (!button) return;
    const card = button.closest<HTMLElement>('.rg-card')!;
    select(card === selected ? undefined : card);
  });
  grid.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !selected) return;
    const toggle = selected.querySelector<HTMLButtonElement>('button')!;
    select();
    toggle.focus({ preventScroll: true });
  });
  grid.addEventListener('focusin', event => {
    const target = event.target as HTMLElement;
    if (!columns.length || !target.matches(':focus-visible')) return;
    paused = true;
    layout();
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  });
  mode.addEventListener('click', () => {
    const top = gallery.getBoundingClientRect().top + scrollY;
    paused = !paused;
    layout();
    if (scrollY > top) window.scrollTo({ top, behavior: 'instant' });
  });
  [wide, tablet, reduced].forEach(query => query.addEventListener('change', layout));
  window.addEventListener('scroll', onScroll, { passive: true });
  layout();
}
