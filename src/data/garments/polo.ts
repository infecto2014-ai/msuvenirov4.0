import type { GarmentPage } from './types';
import { COLOR_MIN } from '../pricing';

const slug = '/pechat-na-polo';
const serviceName = 'Печать на поло';

export const polo: GarmentPage = {
  slug, serviceName,
  title: 'Печать на поло в Калининграде — цены и размеры',
  description: 'Поло Premium из пике с печатью логотипа. Размеры XXS–6XL, цены по тиражу до 49 штук. От 50 штук — индивидуальный расчёт.',
  h1: serviceName, accent: 'в Калининграде',
  crumbs: [
    { href: '/', label: 'Главная' },
    { href: '/pechat-na-odezhde', label: 'Печать на одежде' },
    { href: slug, label: 'Поло' },
  ],
  hero: { priceLabel: 'Поло с печатью' },
  calc: {
    category: 'textile',
    tiles: [
      { id: 'ours', label: 'Поло Premium', product: 'polo' },
      { id: 'own', label: 'Своё поло', product: 'polo', preset: { blank: 'own' }, own: true },
    ],
    lead: 'Выберите формат нанесения и укажите тираж. От 50 штук стоимость согласуем индивидуально.',
  },
  colors: { product: 'polo', sub: `Белые и чёрные поло в наличии. Остальные цвета — под заказ от ${COLOR_MIN.polo} штук.` },
  presets: [{
    title: 'Поло для команды', note: 'Десять поло с одним логотипом формата А6 на груди.',
    product: 'polo', qty: 10, options: { print1: 'a6', print2: 'none' },
  }],
  specs: {
    sub: 'Поло Premium', items: [
      { label: 'Серия', value: 'Premium' },
      { label: 'Модель', value: 'Классическая, унисекс' },
      { label: 'Материал', value: 'Пике' },
      { label: 'Состав', value: '80% хлопка, 20% полиэстера' },
      { label: 'Плотность', value: '200 г/м²' },
      { label: 'Рукав', value: 'Короткий, с манжетой' },
      { label: 'Производство', value: 'Россия' },
    ],
  },
  sizes: {
    sub: 'Мерки тела в сантиметрах',
    adult: {
      columns: ['Российский размер', 'Размер производителя', 'Обхват талии, см', 'Обхват бёдер, см', 'Обхват груди, см'],
      rows: [
        ['40–42', 'XXS', '58–66', '86–94', '78–86'],
        ['42–44', 'XS', '62–70', '90–98', '82–90'],
        ['44–46', 'S', '66–74', '94–102', '86–94'],
        ['46–48', 'M', '70–78', '98–104', '90–98'],
        ['48–50', 'L', '74–82', '102–110', '94–102'],
        ['50–52', 'XL', '78–86', '106–114', '98–106'],
        ['52–54', 'XXL', '82–92', '110–118', '102–110'],
        ['56–58', '3XL', '98–106', '116–124', '110–118'],
        ['60–62', '4XL', '98–106', '126–134', '118–126'],
        ['64–66', '5XL', '114–122', '132–140', '126–134'],
        ['68–70', '6XL', '122–130', '140–148', '134–142'],
      ],
    },
  },
  worksTag: 'korporativ', works: ['/portfolio/corporate-polo.webp'], reviewWords: ['поло'], faqSlug: slug,
  prices: {
    title: 'Стоимость поло', accent: 'и печати',
    lead: 'Цена за одно изделие без нанесения указана в строке «Поло». Добавьте стоимость печати нужного формата.',
    products: [{ id: 'polo', title: 'Поло Premium и нанесение DTF' }], rules: [],
  },
  heads: { details: 'о поло', worksLead: 'Поло с логотипом' },
};
