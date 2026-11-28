// Milliseconds of visible time. The long hold belongs to the drop, not the shirt.
const turnDelay = 200;
const turnOut = 475;
const turnBack = 450;
const dropDuration = 700;
const dropPause = 3000;

function animateHeaderLogo(logo: HTMLElement) {
  const shirt = logo.querySelector<SVGGElement>('[data-logo-shirt]');
  const drop = logo.querySelector<SVGGElement>('[data-logo-drop]');
  if (!shirt || !drop || !('IntersectionObserver' in window) || !shirt.animate) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const ease = getComputedStyle(logo).getPropertyValue('--ease').trim();
  const turnDuration = turnOut + turnBack;
  const cycle = dropDuration + dropPause;
  const animations: Animation[] = [];
  let visible = false;
  let introPending = !reduced.matches;

  function sync() {
    if (reduced.matches) {
      introPending = false;
      for (const animation of animations.splice(0)) animation.cancel();
      return;
    }
    if (!visible || document.hidden) {
      for (const animation of animations) {
        if (animation.playState === 'running') animation.pause();
      }
      return;
    }
    if (animations.length) {
      for (const animation of animations) {
        if (animation.playState !== 'paused') continue;
        // play() rewinds a paused, finished turn if visibility changed on its last frame.
        const end = animation.effect!.getComputedTiming().endTime;
        if (Number(animation.currentTime) < Number(end)) animation.play();
      }
      return;
    }

    const introTime = introPending ? turnDelay + turnDuration : 0;
    if (introPending) {
      introPending = false;
      animations.push(shirt!.animate([
        { transform: 'rotate(0deg) perspective(1200px) rotateY(0deg)', easing: ease },
        { transform: 'rotate(var(--logo-swing-angle)) perspective(1200px) rotateY(var(--logo-turn-angle))', offset: turnOut / turnDuration, easing: ease },
        { transform: 'rotate(0deg) perspective(1200px) rotateY(0deg)' },
      ], { delay: turnDelay, duration: turnDuration }));
    }
    animations.push(drop!.animate([
      { transform: 'scale(1)', easing: 'ease-in-out' },
      { transform: 'scale(.91, var(--logo-drop-scale))', offset: 350 / cycle, easing: 'ease-in-out' },
      { transform: 'scale(1.18, .90)', offset: 515 / cycle, easing: 'ease-in-out' },
      { transform: 'scale(1)', offset: dropDuration / cycle },
      { transform: 'scale(1)' },
    ], { delay: introTime, duration: cycle, iterations: Infinity }));
  }

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(logo);
  document.addEventListener('visibilitychange', sync);
  reduced.addEventListener('change', sync);
}

document.querySelectorAll<HTMLElement>('[data-logo-motion]').forEach(animateHeaderLogo);
