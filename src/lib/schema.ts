// JSON-LD builders. Every page links to the same LocalBusiness by @id.
import { DELIVERY_NOTE } from '@/data/pricing';
import { site } from '@/data/site';
import type { Faq } from '@/data/types';

export const BUSINESS_ID = `${site.url}/#business`;

export const localBusiness = () => ({
  '@context': 'https://schema.org',
  '@type': ['Organization', 'LocalBusiness', 'Store'],
  '@id': BUSINESS_ID,
  name: site.name,
  url: `${site.url}/`,
  image: new URL(site.shareCover.src, site.url).href,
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
  areaServed: { '@type': 'City', name: site.address.city },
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
  const quantity = { value: qty, unitCode: 'H87', unitText: 'шт.' };
  const offers = {
    '@type': 'Offer',
    '@id': canonical.href + '#offer',
    name: qty > 1 ? name + ', ' + qty + ' шт.' : name,
    url: canonical.href,
    price,
    priceCurrency: 'RUB',
    ...(qty > 1 ? { priceSpecification: {
      '@type': 'UnitPriceSpecification', price, priceCurrency: 'RUB',
      referenceQuantity: { '@type': 'QuantitativeValue', ...quantity },
    } } : {}),
    seller: { '@id': BUSINESS_ID },
    ...(availability ? { availability: 'https://schema.org/' + availability } : {}),
    // A variable city-only rate cannot be represented as a fixed shipping rate for RU.
    description: qty > 1 ? 'Цена за весь тираж ' + qty + ' шт. ' + DELIVERY_NOTE : DELIVERY_NOTE,
    availableDeliveryMethod: ['https://schema.org/OnSitePickup', 'https://schema.org/ParcelService'],
    availableAtOrFrom: { '@id': BUSINESS_ID },
  };
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': offers.url + '#product',
    ...(brand?.trim() ? { brand: { '@type': 'Brand', name: brand.trim() } } : {}),
    name: offers.name,
    ...(qty > 1 ? { additionalProperty: {
      '@type': 'PropertyValue', name: 'Тираж', ...quantity,
    } } : {}),
    description,
    url: offers.url,
    image: new URL(image, site.url).href,
    offers,
  };
}

// Unit rates and volume discounts are not standalone, orderable offers.
export const localService = (args: PageDetails & { image: string; serviceType?: string }) => ({
  '@context': 'https://schema.org',
  '@type': 'Service',
  '@id': site.url + args.url + '#service',
  name: args.name,
  serviceType: args.serviceType ?? args.name,
  description: args.description,
  image: new URL(args.image, site.url).href,
  url: site.url + args.url,
  areaServed: { '@type': 'City', name: site.address.city },
  provider: { '@id': BUSINESS_ID },
});

export function pageSchema(page: PageDetails & { image: string }, entities: object[]) {
  const typed = entities as { '@type'?: string; '@id'?: string }[];
  const specialized = typed.find(e => ['AboutPage', 'CollectionPage', 'ContactPage'].includes(e['@type'] ?? ''));
  const subject = typed.find(e => e['@type'] === 'Product') ?? typed.find(e => e['@type'] === 'Service');
  return [{
    '@context': 'https://schema.org', '@type': 'WebPage',
    '@id': page.url + '#webpage', ...page, inLanguage: 'ru-RU',
    isPartOf: { '@id': site.url + '/#website' },
    ...(subject ? { mainEntity: { '@id': subject['@id'] } } : {}),
    ...specialized,
  }, ...entities.filter(e => e !== specialized)];
}
