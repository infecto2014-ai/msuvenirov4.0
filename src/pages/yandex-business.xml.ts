import type { APIRoute } from 'astro';
import { businessCategories, businessOffers } from '@/lib/business-offers';

const xml = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&apos;');

// Profile price list, not the advertising or Market feed.
export const GET: APIRoute = () => {
  const ids = new Set(businessOffers.map(o => o.id));
  if (!ids.size || ids.size !== businessOffers.length || ids.size > 10000) throw Error('Проверьте ID Яндекс Бизнеса');
  const categories = [...new Set(businessOffers.map(o => o.category))].map(id =>
    `      <category id="${id}">${xml(businessCategories[id])}</category>`);
  const offers = businessOffers.map(o => `      <offer id="${xml(o.id)}"${o.confirm ? ' available="unknown"' : ''}>
        <name>${xml(o.name)}</name>
        <vendor>${xml(o.vendor)}</vendor>
        <price>${o.price}</price>
        <currencyId>RUB</currencyId>
        <categoryId>${o.category}</categoryId>
        <picture>${xml(o.picture)}</picture>
        <description>${xml(o.description)}</description>
        <shortDescription>${xml(o.shortDescription)}</shortDescription>
        <url>${xml(o.url)}</url>
      </offer>`);
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<yml_catalog>
  <shop>
    <categories>
${categories.join('\n')}
    </categories>
    <offers>
${offers.join('\n')}
    </offers>
  </shop>
</yml_catalog>
`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
