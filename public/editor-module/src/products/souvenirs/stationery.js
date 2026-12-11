import { flatSide, finishFile } from '../_flat.js';

const springs = [
  { id: 'white', name: 'белая', hex: '#ffffff' },
  { id: 'black', name: 'чёрная', hex: '#1b1b1d' },
];

export function notebook(format) {
  const [width, height] = format === 'a5' ? [148, 210] : [105, 148];
  const frame = [width, height + 5];
  const top = format === 'a5' ? 23 : 17;
  const cover = [2, top, width - 4, frame[1] - top - 2, { proofOnly: true }];
  const file = finishFile('notebook-', springs);
  return {
    id: 'notebook-' + format, title: 'Блокнот А' + format.slice(1), category: 'stationery',
    colors: springs, defaultColor: 'white', colorLabel: 'Цвет пружины', printSurface: '#ffffff', defaultQuantity: 20,
    measurementNote: '30 листов, пружина сверху. Отступ печати от перфорации мастер сверит по шаблону обложки.',
    sides: [
      flatSide('front', 'Передняя обложка', frame, file, cover),
      flatSide('back', 'Задняя обложка', frame, file, cover),
    ],
  };
}
