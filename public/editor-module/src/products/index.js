// Каталог изделий конструктора. Файлы изделий подгружаются по требованию.
export const categories = [
  { id: 'apparel', title: 'Одежда' },
  { id: 'souvenirs', title: 'Сувениры' },
  { id: 'stationery', title: 'Блокноты и канцелярия' },
  { id: 'photo-gifts', title: 'Фотоподарки' },
  { id: 'ornaments', title: 'Новогодние шары' },
];

const stationery = () => import('./souvenirs/stationery.js');
const gifts = () => import('./souvenirs/photo-gifts.js');
const ornaments = () => import('./souvenirs/ornaments.js');

export const products = [
  { id: 'tshirt', category: 'apparel', title: 'Футболка', subtitle: 'короткий рукав', load: () => import('./apparel/tshirt.js') },
  { id: 'longsleeve', category: 'apparel', title: 'Лонгслив', subtitle: 'длинный рукав', load: () => import('./apparel/longsleeve.js') },
  { id: 'hoodie', category: 'apparel', title: 'Худи', subtitle: 'с капюшоном и карманом', load: () => import('./apparel/hoodie.js') },
  { id: 'sweatshirt', category: 'apparel', title: 'Свитшот', subtitle: 'с манжетами', load: () => import('./apparel/sweatshirt.js') },
  { id: 'cap', category: 'apparel', title: 'Бейсболка', subtitle: '5 панелей', load: () => import('./apparel/cap.js') },

  { id: 'mug', category: 'souvenirs', title: 'Кружка', subtitle: 'белая, 330 мл', load: () => import('./souvenirs/mug.js') },
  { id: 'mug-chameleon', category: 'souvenirs', title: 'Кружка-хамелеон', subtitle: 'проявляется от горячего', load: () => import('./souvenirs/mug-chameleon.js') },
  { id: 'shopper', category: 'souvenirs', title: 'Шоппер', subtitle: 'сумка 38×42 см', load: () => import('./souvenirs/shopper.js') },
  { id: 'pillow', category: 'souvenirs', title: 'Подушка', subtitle: '40×40 см', load: () => import('./souvenirs/pillow.js') },
  { id: 'magnet', category: 'souvenirs', title: 'Магнит', subtitle: 'акриловый, 105×70 мм', load: () => import('./souvenirs/magnet.js') },
  { id: 'keychain-acrylic', category: 'souvenirs', title: 'Прямоугольный брелок', subtitle: 'акриловый, 40 × 56 мм', load: () => import('./souvenirs/keychain-acrylic.js') },
  ...['a5', 'a6'].map(format => ({
    id: 'notebook-' + format, category: 'stationery', title: 'Блокнот А' + format.slice(1), subtitle: '30 листов, на пружине',
    load: stationery, select: module => module.notebook(format),
  })),
  ...['a5', 'a4', 'a3', 'heart'].map(format => ({
    id: 'puzzle-' + format, category: 'photo-gifts', title: format === 'heart' ? 'Пазл «Сердце»' : 'Пазл А' + format.slice(1),
    load: gifts, select: module => module.puzzle(format),
  })),
  { id: 'mousepad', category: 'photo-gifts', title: 'Коврик для мыши', subtitle: '20 × 24 см', load: gifts, select: module => module.mousepad },
  { id: 'pennant', category: 'photo-gifts', title: 'Вымпел', subtitle: 'три варианта шнура', load: gifts, select: module => module.flag },
  ...[
    ['square', 'Квадратный фотокамень', '20 × 20 см'],
    ['arch', 'Фотокамень с округлым верхом', '20 × 20 см'],
    ['rectangle', 'Прямоугольный фотокамень', '20 × 30 см'],
  ].map(([form, title, subtitle]) => ({
    id: 'stone-' + form, category: 'photo-gifts', title, subtitle,
    load: gifts, select: module => module.stone(form),
  })),
  ...[
    ['ball', 'Прозрачный шар Ø70 мм', 'две стороны'],
    ['ball-colored', 'Цветной шар Ø80 мм', 'пять цветов корпуса'],
    ['ball-tinsel', 'Шар с мишурой Ø80 мм', 'золотая или серебряная'],
  ].map(([id, title, subtitle]) => ({
    id, title, subtitle, category: 'ornaments', load: ornaments, select: module => module.ornament(id),
  })),
];

export async function loadProduct(id) {
  // Сохранённые макеты используют круглую вставку Ø50 мм и её исходные координаты.
  if (id === 'keychain') return (await import('./souvenirs/keychain.js')).default;
  const p = products.find((x) => x.id === id);
  if (!p) return;
  const module = await p.load();
  return p.select ? p.select(module) : module.default;
}
