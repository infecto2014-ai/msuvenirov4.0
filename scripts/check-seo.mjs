// Check raw build artifacts before the Pages rewrite. Do not fetch or execute the website.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parse } from 'parse5';
import sax from 'sax';
import sharp from 'sharp';
import { businessCategories, businessOffers, businessProduct, configurations } from '../src/lib/business-offers';
import { site } from '../src/data/site';
import { findProduct, rub } from '../src/data/pricing';
import { textileUrlPreset } from '../src/lib/textile-url';
import { objectSelection, objectUrlPreset } from '../src/components/objects/object-model';
import { initialConfig, tshirtOrder } from '../src/lib/tshirt-order';
import { localBusiness, website, BUSINESS_ID } from '../src/lib/schema';
import { collectPages } from './sitemap.mjs';

const [, , mode, dir = 'dist'] = process.argv;
const preview = basename(dir) === 'preview-dist';
const origin = site.url;
const read = file => new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(join(dir, file)));
const clean = s => s.replace(/[\s\u00ad\u200b]+/gu, '');
const problems = [];
let context = dir;
function check(value, message) {
  if (!value) problems.push(context + ' — ' + message);
}
function local(url, image = false) {
  const u = new URL(url);
  assert.equal(u.origin, origin, context + ' — неверный домен');
  const file = join(dir, image ? u.pathname : u.pathname === '/' ? 'index.html' : u.pathname + '.html');
  check(existsSync(file), 'нет файла ' + u.pathname);
  if (image) check(!u.search && !u.hash, 'изображение с параметрами');
  else if (u.hash && existsSync(file)) check(readFileSync(file, 'utf8').includes('id="' + u.hash.slice(1) + '"'), 'нет якоря ' + u.hash);
  return file;
}
function xml(source) {
  const stack = [{ children: [] }];
  const parser = sax.parser(true);
  parser.onopentag = ({ name, attributes }) => {
    const node = { name, attributes, children: [], text: '' };
    stack.at(-1).children.push(node);
    stack.push(node);
  };
  parser.ontext = value => { if (stack.length > 1) stack.at(-1).text += value; };
  parser.onclosetag = () => stack.pop();
  parser.write(source).close();
  assert.equal(stack[0].children.length, 1);
  return stack[0].children[0];
}
function single(parent, name) {
  const nodes = parent.children.filter(n => n.name === name);
  assert.equal(nodes.length, 1, context + ' — нужен один ' + name);
  return nodes[0];
}

async function checkYml() {
  context = 'yandex-business.xml';
  const content = read(context);
  check(Buffer.byteLength(content) <= 15000000 && content.startsWith('<?xml version="1.0" encoding="UTF-8"?>'), 'размер или кодировка');
  const root = xml(content);
  assert.equal(root.name, 'yml_catalog');
  const shop = single(root, 'shop');
  const categories = single(shop, 'categories').children;
  const offers = single(shop, 'offers').children;
  const groups = new Set();
  for (const { name, attributes: { id }, text } of categories) {
    check(name === 'category' && /^\d{1,18}$/.test(id) && !groups.has(id) && text === businessCategories[id], 'категория ' + id);
    groups.add(id);
  }
  check(offers.length > 0 && offers.length <= 10000 && offers.length === businessOffers.length, 'число позиций');
  const ids = new Set();
  for (const node of offers) {
    const { id, available } = node.attributes;
    context = 'YML ' + id;
    const expected = businessOffers.find(o => o.id === id);
    assert(expected && node.name === 'offer' && /^[a-z0-9.-]{1,80}$/.test(id) && !ids.has(id), context);
    ids.add(id);
    const fields = { name: expected.name, vendor: expected.vendor, categoryId: String(expected.category),
      price: String(expected.price), currencyId: 'RUB', ...(expected.url ? { url: expected.url } : {}), picture: expected.picture,
      description: expected.description, shortDescription: expected.shortDescription };
    check(node.children.length === Object.keys(fields).length, 'лишние поля');
    for (const [key, value] of Object.entries(fields)) {
      const field = single(node, key);
      check(value.trim() && field.text === value && !field.children.length, 'значение ' + key);
    }
    check(available === undefined, 'наличие');
    check(groups.has(fields.categoryId) && fields.name.length <= 250 && (!fields.url || fields.url.length <= 512), 'категория или длина');
    check(fields.shortDescription.length <= 250 && fields.description.length <= 3000 &&
      !/https?:|@|\+7[\s(]|8\s?\(\d{3}\)/i.test(fields.description + fields.shortDescription), 'описание');
    check(/^\d+(\.\d+)?$/.test(fields.price) && fields.price.length <= 20 && Number(fields.price) > 0, 'числовая цена');
    const product = businessProduct(expected.source, expected.key);
    const quote = product.quote(expected.selection);
    check(!quote.error && Boolean(quote.from) === expected.starting && expected.qty >= expected.min && quote.total === expected.total, 'расчёт');
    if (['sticker-3d', 'vinyl-sticker'].includes(expected.key)) {
      check(fields.name.includes('см²') && fields.description.includes('см²') && fields.name.includes(expected.qty + ' шт.'), 'площадь');
    } else {
      const perRun = expected.key === 'cal-pocket' || quote.unit * expected.qty !== quote.total;
      check(expected.price === (perRun ? quote.total : quote.unit), 'цена за указанную единицу или тираж');
      if (perRun) check(fields.description.includes('тираж'), 'цена тиража обозначена явно');
      if (expected.qty > 1) check(fields.name.includes(expected.qty + ' шт.') && fields.description.includes(expected.qty + ' шт.') &&
        fields.description.includes(rub(quote.total)), 'тираж');
    }
    if (fields.url) local(fields.url);
    const target = fields.url && new URL(fields.url);
    if (target?.search) {
      const preset = expected.source === 'textile' ? textileUrlPreset(target.search)
        : objectUrlPreset(target.search, expected.source, [product]);
      check(preset?.product === expected.key, 'ссылка на другой товар');
      assert.deepEqual(objectSelection(product, preset), expected.selection, context + ' — ссылка открывает другой вариант');
    }
    const file = local(fields.picture, true);
    const { width, height, format } = await sharp(file).metadata();
    check(format === 'jpeg' && width >= 320 && height >= 240 && Math.max(width, height) <= 5000 && statSync(file).size <= 10000000, 'формат или размер JPEG');
  }
  console.log('YML:', groups.size, 'категорий,', ids.size, 'позиций,', Buffer.byteLength(content), 'байт');
}

const attr = (node, key) => node.attrs?.find(a => a.name === key)?.value;
const text = node => ['script', 'style', 'template'].includes(node.tagName) ? '' :
  (node.value ?? (node.childNodes ?? []).map(text).join(''));
function* walk(node, children = n => n.childNodes ?? []) {
  yield node;
  for (const child of children(node)) yield* walk(child, children);
}
function prop(scope, key) {
  const nodes = [...walk(scope, n => n !== scope && attr(n, 'itemscope') !== undefined ? [] : n.childNodes ?? [])]
    .filter(n => attr(n, 'itemprop') === key);
  assert.equal(nodes.length, 1, context + ' — Microdata ' + key);
  const n = nodes[0];
  const value = attr(n, 'content') ?? attr(n, 'href') ?? text(n);
  assert(value.trim(), context + ' — пустое поле ' + key);
  return value;
}
function checkCatalog(scope, canonical) {
  for (const key of ['name', 'description']) prop(scope, key);
  local(prop(scope, 'image'), true);
  const offers = [...walk(scope)].filter(n => attr(n, 'itemtype') === 'https://schema.org/Offer');
  const urls = new Set();
  check(offers.length > 0, 'пустой каталог');
  for (const offer of offers) {
    check(attr(offer, 'itemprop') === 'itemListElement' && attr(offer, 'itemscope') !== undefined, 'вложение Offer');
    const url = new URL(prop(offer, 'url'), canonical);
    local(url.href);
    check(!urls.has(url.href), 'повтор URL варианта');
    urls.add(url.href);
    const image = prop(offer, 'image');
    local(image, true);
    check([...walk(offer)].some(n => n.tagName === 'img' && origin + attr(n, 'src') === image), 'фото карточки');
    const visible = clean(text(offer));
    const name = prop(offer, 'name');
    const price = Number(prop(offer, 'price'));
    check(clean(text(offer.parentNode)).includes(clean(name.split(', ')[0])) && visible.includes(clean(prop(offer, 'description'))), 'текст карточки');
    check(visible.includes(clean(rub(price))) && price > 0 && prop(offer, 'priceCurrency') === 'RUB', 'цена карточки');
    check(prop(offer, 'availability') === 'https://schema.org/MadeToOrder' && prop(offer, 'seller') === BUSINESS_ID, 'доступность или продавец');
    const [category, id] = url.searchParams.get('calc').split(':');
    const product = findProduct(category, id);
    assert(product?.id === id, context + ' — нет товара ' + id);
    const preset = objectUrlPreset(url.search, category, [product]);
    const selection = objectSelection(product, preset);
    const quote = id === 'tshirt-unisex' ? tshirtOrder(initialConfig).quote : product.quote(selection);
    check(selection.qty === 1 && !quote.from && !quote.error && quote.total === price, 'калькулятор ' + id);
    if (preset.options.variant) check(selection.options.variant === preset.options.variant, 'вариант ' + id);
  }
  const cards = [...walk(scope)].filter(n => attr(n, 'data-gift-panel') !== undefined || attr(n, 'data-price') !== undefined);
  check(cards.length === offers.length, 'предложения и карточки');
}

async function checkSchema() {
  check(readFileSync(join(dir, 'og-image.jpg')).equals(readFileSync(join(dir, site.shareCover.src))),
    'по старому адресу обложки должна открываться текущая версия');
  const urls = [], descriptions = new Set();
  const totals = {};
  for (const file of readdirSync(dir).filter(f => f.endsWith('.html'))) {
    context = file;
    const raw = read(file);
    const dom = parse(raw);
    const nodes = [...walk(dom)].filter(n => n.tagName);
    const select = (k, v) => nodes.filter(n => attr(n, k) === v);
    const ld = select('type', 'application/ld+json').map(n => JSON.parse(n.childNodes[0].value));
    const entities = ld.flatMap(root => [...walk(root, o => Object.values(o).filter(v => v && typeof v === 'object'))]);
    const ofType = t => entities.filter(o => [o['@type']].flat().includes(t));
    const ids = entities.filter(o => o['@id'] && o['@type']).map(o => o['@id']);
    check(ids.length === new Set(ids).size, 'повтор @id');
    check(!['Review','AggregateRating','AggregateOffer','ProductGroup','OfferCatalog'].some(t => ofType(t).length), 'непроверенный тип JSON-LD');
    if (select('name', 'robots').some(n => /noindex/i.test(attr(n, 'content')) && !(preview && attr(n, 'data-preview-only')))) {
      check(!ofType('Product').length && !ofType('Offer').length, 'предложение на служебной странице');
      continue;
    }
    const route = file === 'index.html' ? '/' : '/' + file.slice(0, -5);
    const canonical = origin + route;
    urls.push(canonical);
    const visible = clean(text(dom));
    const meta = key => {
      const tags = select('property', 'og:' + key);
      const value = tags.length === 1 && attr(tags[0], 'content');
      assert(value?.trim(), file + ' — og:' + key);
      return value;
    };
    check(select('rel', 'canonical').length === 1 && attr(select('rel', 'canonical')[0], 'href') === canonical && meta('url') === canonical, 'canonical');
    check(meta('locale') === 'ru_RU' && meta('type') === 'website' && meta('site_name') === site.name && /[а-яё]/i.test(meta('title')), 'Open Graph');
    check(!descriptions.has(meta('description')), 'повтор описания');
    descriptions.add(meta('description'));
    const cover = meta('image');
    local(cover, true);
    const twitter = select('name', 'twitter:image');
    check(twitter.length === 1 && attr(twitter[0], 'content') === cover, 'обложки Twitter и Open Graph различаются');
    check(!raw.includes('/og-image.jpg'), 'устаревшая обложка в метаданных или JSON-LD');
    if (['/kontakty', '/dostavka', '/konstruktor-printov'].includes(route)) {
      check(!select('id', 'also-order-title').length, 'блок допродажи на информационной странице');
      check(select('class', 'info-illustration').some(n => n.tagName === 'img' && attr(n, 'alt')?.trim() &&
        attr(n, 'width') && attr(n, 'height')), 'нет иллюстрации с описанием и размерами');
      check(meta('image:width') === '1200' && meta('image:height') === '630' && !!meta('image:alt'), 'описание обложки');
      check(ofType('ContactPage').length === Number(route === '/kontakty'), 'тип страницы контактов');
    }
    if (['/', '/konstruktor-printov'].includes(route)) {
      check(cover === origin + site.shareCover.src && meta('image:width') === String(site.shareCover.width) &&
        meta('image:height') === String(site.shareCover.height) && meta('image:alt') === site.shareCover.alt, 'фирменная обложка мастерской');
    }
    check(!/https?:\/\/(?:localhost|127\.0\.0\.1|[^/" ]+\.github\.io)|\uFFFD/i.test(raw), 'тестовый домен или кодировка');
    assert.deepEqual(ofType('LocalBusiness'), [localBusiness()], file + ' — данные компании');
    assert.deepEqual(ofType('WebSite'), [website()], file + ' — WebSite');
    const pages = ['WebPage','CollectionPage','AboutPage','ContactPage'].flatMap(ofType);
    check(pages.length === 1 && pages[0].url === canonical && pages[0].isPartOf?.['@id'] === origin + '/#website', 'сущность страницы');
    for (const e of entities) {
      if (e.image) local(e.image, true);
      if (e.logo) local(e.logo, true);
      if (e['@type'] === 'ItemList' || e['@type'] === 'BreadcrumbList') {
        check(e.itemListElement.length > 0, 'пустой список');
        e.itemListElement.forEach((v, i) => {
          check(v.position === i + 1 && v.name?.trim(), 'позиция или название');
          local(v.item ?? v.url);
        });
      }
    }
    const crumbs = ofType('BreadcrumbList');
    check(crumbs.length === Number(route !== '/'), 'число хлебных крошек');
    for (const { itemListElement: trail } of crumbs) {
      check(trail.length >= 2 && trail[0].item === origin + '/' && trail.at(-1).item === canonical &&
        trail.every(i => !/[?#]|\.html$/.test(i.item)), 'путь хлебных крошек');
    }
    for (const faq of ofType('FAQPage')) for (const q of faq.mainEntity) {
      check(q.name && q.acceptedAnswer?.text && visible.includes(clean(q.name)) && visible.includes(clean(q.acceptedAnswer.text)), 'FAQ ' + q.name);
    }
    for (const s of ofType('Service')) {
      check(s.provider?.['@id'] === BUSINESS_ID && s.url === canonical && s.image && s.serviceType && !s.offers, 'услуга');
    }
    const products = ofType('Product');
    check(products.length <= 1 && ofType('Offer').length === products.length, 'количество товаров');
    for (const p of products) {
      const offer = p.offers;
      const match = configurations.find(o => o.url?.split(/[?#]/)[0] === canonical);
      check(p.name && p.description && p.brand?.name && p.image && p['@id'] === canonical + '#product' && p.url === canonical, 'данные товара');
      check(offer.url === canonical && offer.seller?.['@id'] === BUSINESS_ID && offer.priceCurrency === 'RUB' && offer.availability, 'данные предложения');
      check(typeof offer.price === 'number' && offer.price > 0 && match?.total === offer.price && visible.includes(clean(rub(offer.price))), 'цена товара');
      if (match?.qty > 1) {
        const run = match.qty + ' шт.';
        const spec = offer.priceSpecification;
        check(p.name.includes(run) && p.additionalProperty?.value === match.qty && offer.description?.includes('за весь тираж ' + run), 'тираж товара');
        check(spec?.['@type'] === 'UnitPriceSpecification' && spec.price === offer.price && spec.priceCurrency === offer.priceCurrency &&
          spec.referenceQuantity?.value === match.qty && spec.referenceQuantity.unitCode === 'H87', 'цена за тираж');
        const amounts = select('class', 'oc-amount');
        check(amounts.length === 1 && clean(text(amounts[0])).startsWith(clean('Итого за ' + run + ' ' + rub(offer.price))), 'итог калькулятора');
      }
    }
    const catalogs = select('itemtype', 'https://schema.org/OfferCatalog');
    check(catalogs.length === Number(['/fotopodarki','/novogodnie-podarki'].includes(route)), 'число каталогов');
    for (const catalog of catalogs) checkCatalog(catalog, canonical);
    for (const type of ['Product','Service','BreadcrumbList','FAQPage','CollectionPage','ItemList']) {
      if (ofType(type).length) totals[type] = (totals[type] ?? 0) + 1;
    }
  }
  context = 'sitemap.xml';
  const sitemap = preview ? (await collectPages(dir, origin, true)).map(p => p.canonical)
    : xml(read('sitemap.xml')).children.map(n => single(n, 'loc').text);
  assert.deepEqual(sitemap.sort(), urls.sort(), 'Карта сайта не совпала с индексируемыми HTML');
  const robots = read('robots.txt');
  check(robots.includes('Sitemap: ' + origin + '/sitemap.xml') && !/^Disallow:\s*\/(?:$|yandex-business)/m.test(robots), 'robots.txt');
  check(totals.Product === 5 && totals.Service >= 20, 'пропали товарные страницы или услуги');
  console.log('HTML:', urls.length, totals);
}

assert(['schema', 'yml', 'seo'].includes(mode), 'Укажите schema, yml или seo');
if (mode !== 'schema') await checkYml();
if (mode !== 'yml') await checkSchema();
if (problems.length) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
}
