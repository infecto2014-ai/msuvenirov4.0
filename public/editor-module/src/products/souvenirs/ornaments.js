import { flatSide, finishFile } from '../_flat.js';

const bodyColors = [
  { id: 'red', name: 'красный', hex: '#c42736' },
  { id: 'blue', name: 'голубой', hex: '#59b8de' },
  { id: 'green', name: 'зелёный', hex: '#23864f' },
  { id: 'gold', name: 'золотой', hex: '#cba04b' },
  { id: 'silver', name: 'серебряный', hex: '#aeb6bc' },
];
const tinsel = [
  { id: 'tinsel-gold', name: 'золотая', hex: '#cba04b' },
  { id: 'tinsel-silver', name: 'серебряная', hex: '#aeb6bc' },
];

export function ornament(id) {
  if (id === 'ball') {
    const frame = [70, 103];
    const insert = [4.5, 37.5, 61, 61, { shape: 'ellipse', proofOnly: true }];
    return {
      id, title: 'Прозрачный шар Ø70 мм', category: 'ornaments',
      measurementNote: 'Два изображения по сторонам бумажной вставки. Точный диаметр вставки мастер сверит по заготовке.',
      sides: [
        flatSide('front', 'Лицевая сторона', frame, id, insert),
        flatSide('back', 'Обратная сторона', frame, id, insert),
      ],
    };
  }
  const withTinsel = id === 'ball-tinsel';
  const palette = withTinsel ? tinsel : bodyColors;
  const file = finishFile(withTinsel ? 'ball-' : 'ball-colored-', palette);
  return {
    id, title: withTinsel ? 'Шар с мишурой Ø80 мм' : 'Цветной шар Ø80 мм', category: 'ornaments',
    colors: palette, defaultColor: palette[0].id, colorLabel: withTinsel ? 'Мишура' : 'Цвет корпуса', printSurface: '#ffffff',
    sides: [flatSide('front', 'Диск Ø50 мм', [80, 96], file, [15, 33, 50, 50, { shape: 'ellipse' }], {
      // Белый диск на каждом фото совмещён с одной зоной Ø50 мм.
      imageBounds(name) {
        if (name.startsWith('ball-tinsel-')) return [1.4, 3.1, 77.3, 91.8];
        if (name.endsWith('-red')) return [1.7, 2.6, 76.6, 92];
        if (name.endsWith('-silver')) return [2.1, 2.5, 76, 92];
        return [1.7, 2.8, 77.2, 92.4];
      },
    })],
  };
}
