import { flatSide, finishFile } from '../_flat.js';

const puzzleFormats = { a5: [210, 148], a4: [297, 210], a3: [420, 297] };
const heart = 'M .493 .993 C .31 .851 .06 .59 .016 .414 C -.034 .23 .07 .015 .25 .006 ' +
  'C .36 -.003 .441 .049 .5 .13 C .555 .059 .629 .002 .727 .004 C .921 -.006 1.028 .196 .989 .382 ' +
  'C .956 .564 .652 .877 .493 .993 Z';
const arch = 'M 0 1 V .5 A .5 .5 0 0 1 1 .5 V 1 Z';
const pennant = 'M 0 0 H 1 V .71 L .5 1 L 0 .71 Z';
const cords = [
  { id: 'gold', name: 'золотой', hex: '#cba04b' },
  { id: 'tricolor', name: 'триколор', hex: '#d94749' },
  { id: 'blue', name: 'синий', hex: '#2855a4' },
];

// Тёмные стыки белых деталей должны быть видны поверх принта только на превью.
function seams(under) {
  const filter = '<filter id="puzzle-seams" color-interpolation-filters="sRGB">' +
    '<feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -.25 -.5 -.25 0 .94"/>' +
    '<feComposite in2="SourceAlpha" operator="in"/></filter>';
  return '<defs>' + filter + '</defs><g filter="url(#puzzle-seams)">' + under + '</g>';
}

export function puzzle(format) {
  const shaped = format === 'heart';
  const [w, h] = shaped ? [200, 188] : puzzleFormats[format];
  const margin = shaped ? 1 : w * .006;
  const frame = [w + 2 * margin, h + 2 * margin];
  return {
    id: 'puzzle-' + format, title: shaped ? 'Пазл «Сердце»' : 'Пазл А' + format.slice(1), category: 'photo-gifts',
    measurementNote: shaped ? 'Мастер сверит размер и линию реза сердца с заготовкой.' : undefined,
    sides: [flatSide('front', 'Лицевая сторона', frame, shaped ? 'puzzle-heart' : 'puzzle-rect',
      [margin, margin, w, h, shaped ? { outline: heart, proofOnly: true } : { shape: 'round', radius: 1 }], { overlay: seams })],
  };
}

export const mousepad = {
  id: 'mousepad', title: 'Коврик для мыши 20 × 24 см', category: 'photo-gifts',
  sides: [flatSide('front', 'Лицевая сторона', [242, 202], 'mousepad', [1, 1, 240, 200, { shape: 'round', radius: 20 }], {
    // В превью кант виден поверх печати. Для печатного файла используется весь формат 20 × 24 см.
    overlay: under => '<defs><mask id="mousepad-rim"><rect width="242" height="202" fill="white"/>' +
      '<rect x="5.1" y="5.6" width="231.8" height="190.8" rx="15.5" fill="black"/></mask></defs>' +
      '<g mask="url(#mousepad-rim)">' + under + '</g>',
  })],
};

export const flag = {
  id: 'pennant', title: 'Вымпел', category: 'photo-gifts',
  colors: cords, defaultColor: 'gold', colorLabel: 'Цвет шнура', printSurface: '#ffffff',
  measurementNote: 'Мастер сверит форму поля с заготовкой. Кайма, подвес и кисть остаются за пределами печати.',
  sides: [flatSide('front', 'Лицевая сторона', [160, 333], finishFile('pennant-', cords),
    [6.5, 75, 147, 183, { outline: pennant, proofOnly: true }], {
      imageBounds: name => name === 'pennant-gold' ? [0, 6, 160, 310] : [0, 2, 160, 327],
    })],
};

export function stone(form) {
  const width = form === 'rectangle' ? 300 : 200;
  const title = { square: 'Квадратный фотокамень', arch: 'Фотокамень с округлым верхом', rectangle: 'Прямоугольный фотокамень' }[form];
  return {
    id: 'stone-' + form, title: title + (form === 'rectangle' ? ' 20 × 30 см' : ' 20 × 20 см'), category: 'photo-gifts',
    measurementNote: 'Открытый край натурального сланца сохраняется. Форму печатной поверхности мастер сверит с камнем.',
    sides: [flatSide('front', 'Лицевая сторона', [width, 200], 'stone-' + form,
      [8, 8, width - 16, 184, { outline: form === 'arch' ? arch : undefined, shape: 'round', radius: 4, proofOnly: true }])],
  };
}
