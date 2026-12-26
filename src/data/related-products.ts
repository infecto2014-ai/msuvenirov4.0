import { flatLinks, serviceNav } from './site';

const shirt = '/pechat-na-futbolkah';
const hoodie = '/pechat-na-hudi';
const cap = '/pechat-na-kepkah';
const bag = '/pechat-na-shopperah';
const mug = '/pechat-na-kruzhkah';
const sportswear = '/pechat-na-sportivnoy-forme';
const badge = '/znachki';
const sticker = '/nakleyki';
const notebook = '/bloknoty';
const calendar = '/kalendari';
const flyer = '/poligrafiya';
const card = '/vizitki';

const selections: Record<string, string[]> = {
  '/pechat-na-polo': [shirt, hoodie, cap],
  [shirt]: [hoodie, cap, bag, sticker],
  [hoodie]: [shirt, cap, bag],
  [cap]: [shirt, hoodie, sportswear],
  [bag]: [shirt, badge, sticker, notebook],
  [sportswear]: [shirt, cap, hoodie],
  '/pechat-na-svoey-odezhde': [shirt, hoodie, bag],
  '/pechat-na-specodezhde': [shirt, cap, hoodie],
  '/pechat-na-odezhde': [bag, mug, badge, sticker],
  [mug]: [bag, notebook, calendar],
  [badge]: [sticker, shirt, bag],
  [sticker]: [badge, notebook, flyer],
  [notebook]: [mug, sticker, calendar],
  [calendar]: [notebook, mug, card],
  '/shirokoformatnaya-pechat': [sticker, flyer, card],
  [flyer]: [card, sticker, badge],
  [card]: [flyer, sticker, calendar],
  '/dtf-pechat': [shirt, hoodie, bag],
  '/sublimacionnaya-pechat': [sportswear, mug, shirt],
  '/': [],
  '/404': [],
  '/novogodnie-podarki': [],
  '/o-nas': [],
  '/korporativnym-klientam': [],
  '/otzyvy': [],
  '/portfolio': [],
  '/price': [],
  '/dlya-svoih': [shirt, bag, badge],
  '/konstruktor': [],
  '/konstruktor-printov': [],
  '/kontakty': [],
  '/dostavka': [],
};

const defaultSelection = [shirt, mug, bag, sticker];
const catalog = new Map(serviceNav.flatMap(group => flatLinks(group.links)).map(link => [link.href, link]));

export function relatedProducts(path: string) {
  return (selections[path] ?? defaultSelection).map(href => {
    const link = catalog.get(href);
    if (!link) throw new Error(`Категория отсутствует в навигации: ${href}`);
    return link;
  });
}
