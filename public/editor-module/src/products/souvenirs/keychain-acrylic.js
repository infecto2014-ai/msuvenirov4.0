import { flatSide } from '../_flat.js';

const frame = [40, 92];
const insert = [3.3, 39, 33.3, 49.2, { proofOnly: true }];
export default {
  id: 'keychain-acrylic', title: 'Прямоугольный брелок 40 × 56 мм', category: 'souvenirs',
  measurementNote: 'Акриловый корпус 40 × 56 мм. Размер и положение вставки мастер проверит по заготовке.',
  sides: [
    flatSide('front', 'Лицевая сторона', frame, 'keychain-acrylic', insert),
    flatSide('back', 'Обратная сторона', frame, 'keychain-acrylic', insert, { flip: true }),
  ],
};
