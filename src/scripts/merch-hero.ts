import { gsap } from 'gsap';

// Coordinates and width are fractions of the uncropped source image. Angles are degrees.
const heroPrint = {
  desktop: { x: .618, y: .357, width: .27, angle: 13, yaw: -14 },
  mobile: { x: .635, y: .363, width: .285, angle: 14, yaw: -14 },
  hold: .25,
  flight: .9,
  strike: .18,
} as const;

const wideHero = '(min-width: 45rem)';
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

function aroundOrigin(style: CSSStyleDeclaration) {
  const [x, y] = style.transformOrigin.split(' ').map(parseFloat);
  const matrix = new DOMMatrix(style.transform === 'none' ? undefined : style.transform);
  return new DOMMatrix().translate(x, y).multiply(matrix).translate(-x, -y);
}

function project(matrix: DOMMatrix, x: number, y: number) {
  const point = matrix.transformPoint({ x, y });
  return { x: point.x / point.w, y: point.y / point.w };
}

function imagePrint(image: HTMLImageElement, imageFrame: DOMRect) {
  const style = getComputedStyle(image);
  const anchor = matchMedia(wideHero).matches ? heroPrint.desktop : heroPrint.mobile;
  const scale = Math.max(imageFrame.width / image.naturalWidth, imageFrame.height / image.naturalHeight);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  const offset = (value: string, space: number) => value.endsWith('%')
    ? space * parseFloat(value) / 100
    : parseFloat(value);
  const [positionX, positionY] = style.objectPosition.split(' ');
  const x = offset(positionX, imageFrame.width - width) + anchor.x * width;
  const y = offset(positionY, imageFrame.height - height) + anchor.y * height;
  const imageMatrix = aroundOrigin(style);
  const point = project(imageMatrix, x, y);

  return {
    x: imageFrame.left + point.x,
    y: imageFrame.top + point.y,
    width: anchor.width * width * Math.hypot(imageMatrix.a, imageMatrix.b),
    angle: anchor.angle + Math.atan2(imageMatrix.b, imageMatrix.a) * 180 / Math.PI,
    yaw: anchor.yaw,
  };
}

// The heading is painted on a plane, even when its CSS uses a 3D perspective.
function flatten(matrix: DOMMatrix) {
  return new DOMMatrix([
    matrix.m11, matrix.m12, 0, matrix.m14,
    matrix.m21, matrix.m22, 0, matrix.m24,
    0, 0, 1, 0,
    matrix.m41, matrix.m42, 0, matrix.m44,
  ]);
}

function glyphCenter(title: HTMLElement, height: number) {
  const style = getComputedStyle(title);
  const context = document.createElement('canvas').getContext('2d');
  if (!context) return height / 2;
  context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const ink = context.measureText('МЕРЧ');
  const center = (height + ink.fontBoundingBoxAscent - ink.fontBoundingBoxDescent
    - ink.actualBoundingBoxAscent + ink.actualBoundingBoxDescent) / 2;
  return Number.isFinite(center) ? center : height / 2;
}

async function animateHero(hero: HTMLElement) {
  const image = hero.querySelector<HTMLImageElement>('.hero-art img')!;
  const flight = hero.querySelector<HTMLElement>('.merch-flight')!;
  const title = hero.querySelector<HTMLElement>('.merch-title')!;
  const word = hero.querySelector<HTMLElement>('.merch-word')!;
  const shadow = hero.querySelector<HTMLElement>('.merch-shadow')!;
  const strike = hero.querySelector<HTMLElement>('.hero-strike')!;

  const [, fonts] = await Promise.all([
    image.decode(),
    document.fonts.load('700 80px "Merch Oswald"', 'МЕРЧ'),
  ]);
  if (!fonts.length || reduceMotion.matches || hero.dataset.heroFlight !== 'preparing') {
    delete hero.dataset.heroFlight;
    return;
  }

  const frame = flight.getBoundingClientRect();
  const print = imagePrint(image, image.parentElement!.getBoundingClientRect());
  const endMatrix = flatten(aroundOrigin(getComputedStyle(title)));
  const centerX = frame.width / 2;
  const centerY = glyphCenter(title, frame.height);
  const end = project(endMatrix, centerX, centerY);
  const start = { x: print.x - frame.left, y: print.y - frame.top };

  // FLIP: remove the heading's final projection, apply the print's projection,
  // and interpolate around the same ink center so its path is a straight line.
  const inverse = new DOMMatrix().translate(-centerX, -centerY).multiply(endMatrix.inverse());
  const endShape = new DOMMatrix().translate(-end.x, -end.y)
    .multiply(endMatrix).translate(centerX, centerY);
  const scale = print.width / frame.width;
  const perspective = new DOMMatrix();
  perspective.m34 = -1 / (print.width * 2.2);
  const startShape = perspective.rotate(0, print.yaw, print.angle).scale(scale, scale * .88);
  const state = { progress: 0 };
  const render = () => {
    const mix = (from: number, to: number) => from + (to - from) * state.progress;
    const m = new DOMMatrix([
      mix(startShape.m11, endShape.m11 / endShape.m44),
      mix(startShape.m12, endShape.m12 / endShape.m44),
      0, mix(startShape.m14, endShape.m14 / endShape.m44),
      mix(startShape.m21, endShape.m21 / endShape.m44),
      mix(startShape.m22, endShape.m22 / endShape.m44),
      0, mix(startShape.m24, endShape.m24 / endShape.m44),
      0, 0, 1, 0,
      0, 0, 0, 1,
    ]);
    flight.style.transform = new DOMMatrix().translate(mix(start.x, end.x), mix(start.y, end.y))
      .multiply(m).multiply(inverse).toString();
  };

  const shadowOpacity = getComputedStyle(shadow).opacity;
  const finish = () => {
    timeline.kill();
    gsap.set([flight, word, shadow, strike], { clearProps: 'transform,opacity' });
    delete hero.dataset.heroFlight;
    window.removeEventListener('resize', finish);
    reduceMotion.removeEventListener('change', finish);
  };
  const land = heroPrint.hold + heroPrint.flight;
  const timeline = gsap.timeline({ onComplete: finish, defaults: { ease: 'power2.out' } });
  gsap.set(shadow, { opacity: 0 });
  gsap.set(word, { opacity: .86 });
  gsap.set(strike, { opacity: 0, scaleX: 0 });
  render();
  timeline.to(state, { progress: 1, duration: heroPrint.flight, onUpdate: render }, heroPrint.hold)
    .to(word, { opacity: 1, duration: heroPrint.flight }, heroPrint.hold)
    .to(shadow, { opacity: shadowOpacity, duration: .16 }, land - .12)
    .to(strike, { opacity: 1, scaleX: 1, duration: heroPrint.strike }, land);
  hero.dataset.heroFlight = 'playing';
  window.addEventListener('resize', finish);
  reduceMotion.addEventListener('change', finish);
}

const hero = document.querySelector<HTMLElement>('[data-merch-hero][data-hero-flight="preparing"]');
if (hero) {
  animateHero(hero).catch(() => { delete hero.dataset.heroFlight; });
}
