// Условия хлопкового шоппера общие для автономного конструктора и каталога сайта.
export const naturalCotton = { id: 'natural', label: 'Натуральный', swatch: '#efe6d2' };
export const whiteShopperMinimum = 10;
export const coloredShopperMinimum = 10;

/** @param {string | null} color */
export function shopperMinimum(color) {
  if (color === 'natural' || color === 'black') return 1;
  return color === 'white' ? whiteShopperMinimum : coloredShopperMinimum;
}
