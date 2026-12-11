import { flatSide } from '../_flat.js';
import { workshopColors } from './_garment.js';

const front = [200, 173];
const profile = [245, 144];
const sideField = [104, 49, 72, 40, { proofOnly: true }];

export default {
  id: 'cap', title: 'Бейсболка', category: 'apparel',
  colors: workshopColors.filter(color => !color.legacy), defaultColor: 'white',
  measurementNote: 'Пять панелей. Спереди ориентир около 11 × 6 см. Размер и положение нанесений мастер сверит по панели.',
  sides: [
    flatSide('front', 'Спереди', front, 'cap-front', [45, 37, 110, 60, { proofOnly: true }], { tint: true }),
    flatSide('left-panel', 'Слева', profile, 'cap-side', sideField, { tint: true }),
    flatSide('right-panel', 'Справа', profile, 'cap-side',
      [profile[0] - sideField[0] - sideField[2], ...sideField.slice(1)], { tint: true, flip: true }),
    flatSide('back', 'Над застёжкой', [200, 160], 'cap-back', [62, 45, 76, 30, { proofOnly: true }], { tint: true }),
  ],
};
