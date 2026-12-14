import { photoPresenter } from './photo-presenter';

for (const dialog of document.querySelectorAll<HTMLDialogElement>('[data-work-dialog]')) {
  const section = dialog.parentElement!;
  if (typeof dialog.showModal !== 'function') continue;
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  let enlarged = dialog.querySelector('img')!;
  const showPhoto = photoPresenter(enlarged);
  const title = dialog.querySelector('h3')!;
  const description = dialog.querySelector('p')!;
  const action = dialog.querySelector<HTMLAnchorElement>('figcaption a')!;
  const form = dialog.querySelector('form')!;
  let trigger: HTMLAnchorElement | undefined;
  let flight: Animation | undefined;
  let closing = false;

  function transition(closingPhoto: boolean) {
    flight?.cancel();
    const thumb = trigger?.querySelector(':scope > img') as HTMLImageElement | null;
    if (section.querySelector('.works-mosaic') || !motion.matches || !thumb || !trigger?.matches('.work-photo')) return;
    const box = trigger.getBoundingClientRect();
    const dest = enlarged.getBoundingClientRect();
    if (!dest.width || !dest.height) return;
    dialog.setAttribute('data-transit', '');

    // Scale the uncropped photograph, then reproduce the thumbnail's object-position.
    const scale = Math.max(box.width / dest.width, box.height / dest.height);
    const [px, py] = getComputedStyle(thumb).objectPosition.split(' ').map(parseFloat);
    const cropX = Math.max(0, dest.width - box.width / scale);
    const cropY = Math.max(0, dest.height - box.height / scale);
    const left = cropX * px / 100;
    const top = cropY * py / 100;
    const x = box.left - dest.left - left * scale;
    const y = box.top - dest.top - top * scale;
    const frames = [
      { transform: `translate(${x}px,${y}px) scale(${scale})`,
        clipPath: `inset(${top}px ${cropX - left}px ${cropY - top}px ${left}px)` },
      { transform: 'none', clipPath: 'inset(0px 0px 0px 0px)' },
    ];
    flight = enlarged.animate(closingPhoto ? frames.reverse() : frames, {
      duration: closingPhoto ? 340 : 520, easing: 'cubic-bezier(.3,.04,.14,1)', fill: 'backwards',
    });
    return flight;
  }

  function dismiss() {
    if (closing) return;
    closing = true;
    dialog.setAttribute('data-closing', '');
    let animation: Animation | undefined;
    if (motion.matches && flight?.playState === 'running') {
      animation = flight;
      animation.reverse();
    } else {
      animation = transition(true);
    }
    if (animation) animation.finished.then(() => dialog.close(), () => dialog.close());
    else dialog.close();
  }

  section.querySelectorAll('[data-work-photo]').forEach(link => link.setAttribute('aria-haspopup', 'dialog'));
  section.addEventListener('click', event => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('[data-work-photo]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const photo = link.querySelector<HTMLImageElement>(':scope > img')!;
    trigger = link;
    enlarged = showPhoto(photo, link.href);
    title.textContent = link.dataset.title ?? photo.alt;
    description.textContent = link.dataset.description ?? '';
    description.hidden = !description.textContent;
    action.hidden = !link.dataset.target || !link.dataset.action;
    action.textContent = link.dataset.action ?? '';
    if (link.dataset.target) action.setAttribute('href', link.dataset.target);
    else action.removeAttribute('href');
    link.focus({ preventScroll: true });
    dialog.toggleAttribute('data-restore-gutter', innerWidth > document.documentElement.clientWidth);
    dialog.showModal();
    const opening = transition(false);
    opening?.finished.then(() => {
      if (!closing) dialog.removeAttribute('data-transit');
    }, () => {});
  });

  form.addEventListener('submit', event => { event.preventDefault(); dismiss(); });
  motion.addEventListener('change', () => {
    if (motion.matches) return;
    flight?.cancel();
    dialog.removeAttribute('data-transit');
  });
  dialog.addEventListener('cancel', event => { event.preventDefault(); dismiss(); });
  dialog.addEventListener('click', event => { if (event.target === dialog) dismiss(); });
  dialog.addEventListener('close', () => {
    flight?.cancel();
    closing = false;
    dialog.removeAttribute('data-closing');
    dialog.removeAttribute('data-transit');
    trigger?.focus({ preventScroll: true });
  });
}
