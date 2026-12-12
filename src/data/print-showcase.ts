import cushion from '@/assets/showcase/show-cushion.png';
import ornament from '@/assets/showcase/show-ornament.png';
import puzzle from '@/assets/showcase/show-puzzle.png';
import slate from '@/assets/showcase/show-slate.png';
import mirror from '@/assets/showcase/show-mirror.png';
import mousepad from '@/assets/showcase/show-mousepad.png';
import calendar from '@/assets/showcase/show-calendar.png';
import magnet from '@/assets/showcase/show-magnet.png';
import keychain from '@/assets/showcase/show-keychain.png';
import polo from '@/assets/showcase/show-polo.png';
import notebook from '@/assets/showcase/show-notebook.png';
import socks from '@/assets/showcase/show-socks.png';
import tshirt from '@/assets/showcase/tshirt.png';
import mug from '@/assets/showcase/mug.png';
import shopper from '@/assets/showcase/shopper.png';
import badges from '@/assets/showcase/badges.png';
import hoodie from '@/assets/showcase/hoodie.png';
import cap from '@/assets/showcase/cap.png';
import sport from '@/assets/showcase/sport.png';
import pennant from '@/assets/showcase/pennant.png';
import stickers from '@/assets/showcase/stickers.png';
import workwear from '@/assets/showcase/workwear.png';

// Layout is x, y, width, height and tilt. Captions have their own x and y in the same units.
export const printShowcase = [
  {
    name: 'Печать на футболках',
    text: 'Нанесём рисунок, надпись или логотип. Можно выбрать футболку у нас или принести свою.',
    alt: 'Белая футболка с рыцарем в доспехах и надписью Königsberg',
    editorProduct: 'tshirt', calcHref: '/pechat-na-futbolkah#tshirt-calc', href: '/pechat-na-futbolkah', image: tshirt, layout: [1, 6, 49, 44, -7], caption: [12, 4],
  },
  {
    name: 'Печать на кружках',
    text: 'Печатаем фотографии, рисунки и надписи на кружках. Подберём модель под ваш макет.',
    alt: 'Белая кружка с надписью «Чайный алкаш» и персонажем с чашкой в руке',
    editorProduct: 'mug', calcHref: '/pechat-na-kruzhkah#calc-title', href: '/pechat-na-kruzhkah', image: mug, layout: [44, 0, 25, 23, 2], caption: [54, -2.4],
  },
  {
    name: 'Печать на шопперах',
    text: 'Напечатаем рисунок на хлопковом шоппере или на сумке для сублимации. Можно принести свою.',
    alt: 'Чёрный шоппер с чёрно-белым фотоколлажем и надписью Girlfriend',
    editorProduct: 'shopper', calcHref: '/pechat-na-shopperah#g-calc-title', href: '/pechat-na-shopperah', image: shopper, layout: [61, 10, 36, 41, 8], caption: [79, 54.3],
  },
  {
    name: 'Печать на закатных значках',
    text: 'Сделаем круглые значки с вашим рисунком, логотипом или надписью.',
    alt: 'Два круглых значка с красно-золотым гербом. Рядом видна булавка на обороте значка',
    calcHref: '/znachki#calc-title', href: '/znachki', image: badges, layout: [90, 1, 21, 20, -6], caption: [99, -0.8],
  },
  {
    name: 'Печать на худи',
    text: 'Рисунок можно напечатать на груди, на спине или на рукаве худи.',
    alt: 'Чёрное худи с семейными фотографиями внутри букв PAPA',
    editorProduct: 'hoodie', calcHref: '/pechat-na-hudi#g-calc-title', href: '/pechat-na-hudi', image: hoodie, layout: [102, 9, 42, 43, 5], caption: [122, 54.4],
  },
  {
    name: 'Печать на кепках',
    text: 'Печатаем логотипы, рисунки и надписи на бейсболках. Можно принести свою.',
    alt: 'Чёрная кепка с белым логотипом «Мастерская сувениров»',
    calcHref: '/pechat-na-kepkah#g-calc-title', href: '/pechat-na-kepkah', image: cap, layout: [133, 0, 27, 18, -8], caption: [145, -2.4],
  },
  {
    name: 'Печать на спортивной форме',
    text: 'Нанесём фамилии, номера и эмблемы на форму для команды.',
    alt: 'Белая игровая футболка с фамилией Иванов и номером 10 на спине',
    calcHref: '/pechat-na-sportivnoy-forme#g-calc-title', href: '/pechat-na-sportivnoy-forme', image: sport, layout: [146, 19, 33, 33, 5], caption: [154, 20],
  },
  {
    name: 'Печать на вымпелах',
    text: 'Вымпел с вашим рисунком или эмблемой.',
    alt: 'Вымпел 336-й бригады с якорем и красно-синей кистью',
    href: '/fotopodarki#vympel', image: pennant, layout: [161, 0, 23, 24, -8], caption: [171, -2.4],
  },
  {
    name: '3D-стикеры',
    text: 'Объёмные стикеры с вашим изображением. Можно сделать отдельную наклейку или набор.',
    alt: 'Пять круглых объёмных стикеров с эмблемой BMW Königsberg Club',
    calcHref: '/nakleyki#calc-title', href: '/nakleyki', image: stickers, layout: [178, 26, 24, 20, 7], caption: [184, 24.6],
  },
  {
    name: 'Печать на спецодежде',
    text: 'Нанесём логотип или надпись на рабочую одежду.',
    alt: 'Синяя рабочая куртка со светоотражающей полосой и логотипом на спине',
    calcHref: '/pechat-na-specodezhde#g-calc-title', href: '/pechat-na-specodezhde', image: workwear, layout: [198, 5, 42, 44, -4], caption: [212, 8],
  },
  {
    name: 'Подушка с фото',
    text: 'Напечатаем портрет на белой съёмной наволочке 40 × 40 см. Для оборота можно выбрать вторую фотографию.',
    alt: 'Белая подушка с портретом золотистого ретривера в косынке',
    href: '/fotopodarki#podushka', image: cushion, layout: [242, 10, 37, 35, -6], caption: [259, 8],
  },
  {
    name: 'Ёлочный шар с фото',
    text: 'В прозрачный шар можно вставить два снимка. Поверните его, чтобы увидеть вторую фотографию.',
    alt: 'Объёмный прозрачный ёлочный шар с лисой и красной лентой',
    href: '/fotopodarki#shary', image: ornament, layout: [280, 0, 20, 23, 6], caption: [290, -1],
  },
  {
    name: 'Фотопазл',
    text: 'Выберите фотографию и форму пазла. Сделаем прямоугольный пазл или сердце с вашим снимком.',
    alt: 'Пазл в форме сердца с морским закатом',
    href: '/fotopodarki#pazly', image: puzzle, layout: [278, 29, 25, 24, -5], caption: [290, 54],
  },
  {
    name: 'Фотокамень',
    text: 'Перенесём снимок на натуральный сланец. По краям фотографии останется видна фактура камня.',
    alt: 'Квадратный сланцевый фотокамень с маяком на дюне',
    href: '/fotopodarki#kamni', image: slate, layout: [305, 9, 34, 32, 5], caption: [322, 7],
  },
  {
    name: 'Карманное зеркальце',
    text: 'На круглой крышке можно напечатать цветы, инициалы или любимый снимок.',
    alt: 'Серебристое карманное зеркальце с маками на крышке',
    href: '/fotopodarki#zerkaltse', image: mirror, layout: [341, 0, 22, 22, -4], caption: [352, -1],
  },
  {
    name: 'Коврик для мыши',
    text: 'На коврике 20 × 24 см поместится панорама побережья, рисунок или логотип.',
    alt: 'Прямоугольный коврик для мыши с морскими волнами',
    href: '/fotopodarki#kovrik', image: mousepad, layout: [341, 29, 28, 21, 6], caption: [355, 52],
  },
  {
    name: 'Настольный календарь',
    text: 'Сделаем календарь-домик для рабочего стола с вашей фотографией или фирменным рисунком.',
    alt: 'Настольный календарь с лесным пейзажем',
    calcHref: '/kalendari?calc=calendars:cal-desk#calc-title', href: '/kalendari', image: calendar, layout: [371, 8, 31, 34, -5], caption: [386, 6],
  },
  {
    name: 'Акриловый магнит',
    text: 'Поместим ваш снимок под прозрачную акриловую крышку. Можно выбрать квадрат или панораму.',
    alt: 'Квадратный фотомагнит с иллюстрацией трамвая',
    href: '/fotopodarki#magnity', image: magnet, layout: [405, 0, 20, 21, 5], caption: [415, -1],
  },
  {
    name: 'Брелок с фото',
    text: 'В прозрачный акриловый брелок можно поставить разные изображения с двух сторон.',
    alt: 'Прозрачный брелок с портретом рыжего кота',
    href: '/fotopodarki#breloki', image: keychain, layout: [406, 28, 19, 24, -8], caption: [415, 54],
  },
  {
    name: 'Печать на поло',
    text: 'Разместим логотип команды или компании на поло.',
    alt: 'Тёмно-синее поло с зелёной волной на груди',
    calcHref: '/pechat-na-polo#g-calc-title', href: '/pechat-na-polo', image: polo, layout: [428, 7, 36, 37, 5], caption: [446, 5],
  },
  {
    name: 'Блокноты с принтом',
    text: 'Оформим обложку блокнота вашим рисунком или логотипом.',
    alt: 'Блокнот на пружине с парусной регатой на обложке',
    calcHref: '/bloknoty#paper-calc-title', href: '/bloknoty', image: notebook, layout: [466, 0, 21, 23, -6], caption: [476, -1],
  },
  {
    name: 'Носки с принтом',
    text: 'Напечатаем небольшой портрет, рисунок или логотип у резинки каждого носка.',
    alt: 'Пара белых носков с пингвинами у резинок',
    href: '/fotopodarki#noski', image: socks, layout: [467, 27, 23, 25, 7], caption: [478, 54],
  },
] as const;
