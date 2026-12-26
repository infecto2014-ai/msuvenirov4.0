// Business facts (NAP), contacts and navigation — one place for the whole site.

const opens = '11:00';
const closes = '20:00';

export const site = {
  name: 'Мастерская сувениров',
  url: 'https://msuvenirov.ru',
  shareCover: {
    src: '/og-home-heron-v1.jpg',
    width: 1200,
    height: 630,
    alt: 'Футболка и кружка с принтом цапли — Мастерская сувениров, Калининград',
  },
  phone: '+7 (952) 114-23-50',
  phoneHref: 'tel:+79521142350',
  email: 'msuvenirov39@yandex.ru',
  address: {
    city: 'Калининград',
    street: 'ул. Генерала Челнокова, 9',
    place: 'ТЦ «Экватор», 2 этаж',
    region: 'Калининградская область',
    lat: 54.737514,
    lng: 20.487384,
  },
  opens, closes,
  hours: `Ежедневно ${opens}–${closes}`,
  hoursSchema: `Mo-Su ${opens}-${closes}`,
  founded: 2019,
  legal: {
    name: 'ИП Леднева Анна Сергеевна',
    ogrnip: '320392600008196',
    inn: '392301771670',
  },
  social: {
    telegram: 'https://t.me/msuvenirov39zakaz',
    max: 'https://max.ru/u/f9LHodD0cOLo7HDSJw672fSH82yru_atZ9KDVODSf_2mghJHg1xe7H2qOC8',
    vk: 'https://vk.com/msuvenirov39',
  },
  /** онлайн-конструктор принтов */
  constructorUrl: '/konstruktor',
  yandexMapsOrg: 'https://yandex.ru/maps/org/105530576058',
  twoGis: 'https://2gis.ru/kaliningrad/firm/70000001042531447/tab/reviews',
  avito: 'https://www.avito.ru/brands/i75765968/all/predlozheniya_uslug',
  /**
   * Update the rating and its verification date together after checking the platform.
   * Shown as text with links; NOT put into AggregateRating markup (self-published ratings are not allowed there).
   */
  ratings: [
    { platform: 'Авито', checked: '2026-11-01', rating: 5.0, href: 'https://www.avito.ru/brands/i75765968/all/predlozheniya_uslug' },
    { platform: 'Яндекс Карты', checked: '2026-12-26', rating: 5.0, href: 'https://yandex.ru/maps/org/105530576058/reviews/' },
    { platform: '2ГИС', checked: '2026-12-13', rating: 4.8, href: 'https://2gis.ru/kaliningrad/firm/70000001042531447/tab/reviews' },
  ],
  metrikaId: 108361089,
} as const;

export interface NavLink {
  href: string;
  label: string;
  /** nested pages shown as a collapsible list under this link in the menu (owner, 06.11.2026: «Печать на одежде») */
  children?: NavLink[];
}

/** a group's links with the nested ones listed right after their parent (footer and active-page checks) */
export const flatLinks = (links: NavLink[]): NavLink[] => links.flatMap((l) => [l, ...(l.children ?? [])]);

/** Service landing pages grouped for the menu and footer. */
export const serviceNav: { group: string; links: NavLink[] }[] = [
  {
    group: 'Одежда',
    links: [
      {
        href: '/pechat-na-odezhde',
        label: 'Печать на одежде',
        children: [
          { href: '/pechat-na-futbolkah', label: 'Футболки' },
          { href: '/pechat-na-polo', label: 'Поло' },
          { href: '/pechat-na-hudi', label: 'Худи' },
          { href: '/pechat-na-shopperah', label: 'Шопперы' },
          { href: '/pechat-na-kepkah', label: 'Бейсболки' },
          { href: '/pechat-na-specodezhde', label: 'Спецодежда' },
          { href: '/pechat-na-sportivnoy-forme', label: 'Спортивная форма' },
        ],
      },
      { href: '/pechat-na-svoey-odezhde', label: 'Печать на вашей вещи' },
      { href: '/sublimacionnaya-pechat', label: 'Сублимационная печать' },
      { href: '/dtf-pechat', label: 'DTF и сублимация без нанесения' },
    ],
  },
  {
    group: 'Подарки и сувениры',
    links: [
      { href: '/pechat-na-kruzhkah', label: 'Печать на кружках' },
      { href: '/znachki', label: 'Значки' },
      { href: '/fotopodarki', label: 'Фотоподарки' },
      { href: '/novogodnie-podarki', label: 'Новогодние подарки' },
      { href: '/nakleyki', label: 'Стикеры' },
    ],
  },
  {
    group: 'Полиграфия',
    links: [
      { href: '/vizitki', label: 'Визитки' },
      { href: '/poligrafiya', label: 'Листовки и флаеры' },
      { href: '/bloknoty', label: 'Блокноты' },
      { href: '/kalendari', label: 'Календари' },
      { href: '/shirokoformatnaya-pechat', label: 'Широкоформатная печать' },
    ],
  },
];

export const mainNav: NavLink[] = [
  { href: site.constructorUrl, label: 'Конструктор' },
  { href: '/korporativnym-klientam', label: 'Для бизнеса' },
  { href: '/portfolio', label: 'Наши работы' },
  { href: '/o-nas', label: 'О нас' },
  { href: '/otzyvy', label: 'Отзывы' },
];

export const infoNav: NavLink[] = [
  { href: '/#faq', label: 'Вопросы и ответы' },
  { href: '/otzyvy', label: 'Отзывы' },
];
