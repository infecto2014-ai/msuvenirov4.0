const stopWords = new Set(['и', 'на', 'с', 'со', 'в', 'во', 'для', 'по', 'из']);
const endings = /(?:иями|ями|ами|ыми|ими|ого|его|ому|ему|иях|ях|ах|ов|ев|ей|ые|ие|ая|яя|ое|ее|ую|юю|ым|им|ых|их|ый|ий|ой|ом|ем|ам|ям|ою|ею|[аяуюыиеоь])$/u;
const invariable = new Set(['худи', 'поло', 'фото', 'лого']);

function words(value: string) {
  const normalized = value.toLowerCase().replaceAll('ё', 'е')
    .replace(/дтф/gu, 'dtf').replace(/3[\s-]*[dд]/gu, '3d')
    .replace(/[aа][\s-]*([0-6])(?=$|[^\p{L}\p{N}])/gu, 'а$1');
  return normalized.match(/[\p{L}\p{N}]+/gu) ?? [];
}

function stem(word: string) {
  if (invariable.has(word) || !/^[а-я]{4,}$/u.test(word)) return word;
  const shortened = word.replace(endings, '');
  return shortened.length >= 3 ? shortened : word;
}

const aliases = new Map<string, string>();
for (const group of [
  'футболка футболок',
  'кружка кружек фотокружка',
  'кепка кепок бейсболка бейсболок',
  'худи толстовка толстовок',
  'шоппер шопер сумка сумок',
  'наклейка наклеек стикер',
  'флаер флайер листовка листовок',
  'фотопазл пазл',
  'визитка визиток',
  'брелок брелки брелка',
  'принт логотип лого',
  'значок значки значков значком',
  'своя свое свой своей свою своем своих ваша ваше вашей вашу вашем ваших',
]) {
  const [canonical, ...forms] = group.split(' ');
  for (const word of [canonical, ...forms]) aliases.set(stem(word), stem(canonical));
}

function key(word: string) {
  const base = stem(word);
  return aliases.get(base) ?? base;
}

export function priceSearchTerms(query: string) {
  return words(query
    .replace(/(^|[^а-яё])визитн[а-яё]+\s+карточ[а-яё]+(?=$|[^а-яё])/giu, '$1визитка')
    .replace(/(^|[^а-яё])записн[а-яё]+\s+книж[а-яё]+(?=$|[^а-яё])/giu, '$1блокнот'))
    .filter((word, index, all) =>
      !stopWords.has(word) && !(index === 0 && word === 'печать' && all[1] === 'на'));
}

export function priceSearchIndex(value: string) {
  const tokens = [...new Set(words(value))];
  return { tokens, keys: new Set(tokens.map(key)) };
}

export function matchesPriceSearch(terms: string[], index: ReturnType<typeof priceSearchIndex>) {
  return terms.every((term, position) => index.keys.has(key(term)) ||
    (position === terms.length - 1 && term.length >= 3 && /\p{L}/u.test(term) &&
      index.tokens.some(token => token.startsWith(term))));
}
