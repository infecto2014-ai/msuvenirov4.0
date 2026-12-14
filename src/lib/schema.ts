// JSON-LD builders. Every page links to the same LocalBusiness by @id.
import { DELIVERY_NOTE } from '@/data/pricing';
import { site } from '@/data/site';
import type { Faq } from '@/data/types';

export const BUSINESS_ID = `${site.url}/#business`;

export const localBusiness = () => ({
  '@context': 'https://schema.org',
  '@type': ['LocalBusiness', 'Store'],
  '@id': BUSINESS_ID,
  name: site.name,
  url: `${site.url}/`,
  image: `${site.url}/og-image.jpg`,
  logo: `${site.url}/favicon-512.png`,
  telephone: site.phoneHref.slice(4),
  email: site.email,
  priceRange: '₽₽',
  paymentAccepted: 'Наличные, банковская карта, оплата по QR-коду, безналичный расчёт',
  currenciesAccepted: 'RUB',
  // The terms differ for personal designs and standard purchases.
  hasMerchantReturnPolicy: {
    '@type': 'MerchantReturnPolicy',
    merchantReturnLink: `${site.url}/public-offer`,
  },
  foundingDate: String(site.founded),
  address: {
    '@type': 'PostalAddress',
    streetAddress: `${site.address.street}, ${site.address.place}`,
    addressLocality: site.address.city,
    addressRegion: site.address.region,
    addressCountry: 'RU',
  },
  geo: { '@type': 'GeoCoordinates', latitude: site.address.lat, longitude: site.address.lng },
  openingHoursSpecification: [
    {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
      opens: site.opens,
      closes: site.closes,
    },
  ],
  hasMap: site.yandexMapsOrg,
  sameAs: [site.social.vk, site.social.telegram, site.yandexMapsOrg, site.twoGis, site.avito],
});

export const website = () => ({
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  '@id': `${site.url}/#website`,
  url: `${site.url}/`,
  name: site.name,
  inLanguage: 'ru-RU',
  publisher: { '@id': BUSINESS_ID },
});

export const breadcrumbs = (items: { name: string; href: string }[]) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map((it, i) => ({
    '@type': 'ListItem',
    position: i + 1,
    name: it.name,
    item: `${site.url}${it.href === '/' ? '/' : it.href}`,
  })),
});

export const faqPage = (faq: Faq[]) => ({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
});

type PageDetails = { name: string; description: string; url: string };

export type ProductFacts = {
  brand?: string;
  availability?: 'InStock' | 'OutOfStock' | 'LimitedAvailability' | 'PreOrder' | 'BackOrder';
};
type ProductDetails = PageDetails & ProductFacts & { image: string; price: number; qty?: number };

export function productSchema({ name, description, url, image, price, qty = 1, brand, availability }: ProductDetails) {
  if (!Number.isFinite(price) || price <= 0 || !Number.isSafeInteger(qty) || qty < 1) {
    throw new Error('Проверьте цену и тираж для ' + name);
  }
  const canonical = new URL(url, site.url);
  if (canonical.origin !== site.url || canonical.href !== site.url + canonical.pathname ||
      canonical.pathname.endsWith('/') || canonical.pathname.endsWith('.html') ||
      (url !== canonical.pathname && url !== canonical.href)) {
    throw new Error('Нужен канонический URL товара: ' + url);
  }
  const offers = {
    '@type': 'Offer',
    url: canonical.href,
    price,
    priceCurrency: 'RUB',
    seller: { '@id': BUSINESS_ID },
    ...(availability ? { availability: 'https://schema.org/' + availability } : {}),
    // A variable city-only rate cannot be represented as a fixed shipping rate for RU.
    availableDeliveryMethod: [
      'https://schema.org/OnSitePickup',
      { '@type': 'ParcelService', name: 'Доставка по Калининграду', description: DELIVERY_NOTE },
    ],
    availableAtOrFrom: { '@id': BUSINESS_ID },
  };
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': offers.url + '#product',
    ...(brand?.trim() ? { brand: { '@type': 'Brand', name: brand.trim() } } : {}),
    name: qty > 1 ? name + ', ' + qty + ' шт.' : name,
    description,
    url: offers.url,
    image: new URL(image, site.url).href,
    offers,
  };
}

export const localService = (args: PageDetails) => ({
  '@context': 'https://schema.org',
  '@type': 'Service',
  name: args.name,
  description: args.description,
  url: `${site.url}${args.url}`,
  areaServed: { '@type': 'City', name: site.address.city },
  provider: { '@id': BUSINESS_ID },
});

export const service = (args: PageDetails & { lowPrice: number; priceUnit?: string; highPrice?: number; offerCount?: number }) => ({
  ...localService(args),
  offers: {
    '@type': 'AggregateOffer',
    priceCurrency: 'RUB',
    lowPrice: args.lowPrice,
    ...(args.priceUnit ? { priceSpecification: { '@type': 'UnitPriceSpecification', price: args.lowPrice, priceCurrency: 'RUB', unitText: args.priceUnit } } : {}),
    ...(args.highPrice ? { highPrice: args.highPrice } : {}),
    ...(args.offerCount ? { offerCount: args.offerCount } : {}),
  },
});
