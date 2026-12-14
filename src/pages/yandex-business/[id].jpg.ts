import type { APIRoute } from 'astro';
import sharp from 'sharp';
import { businessOffers } from '@/lib/business-offers';

// Separate static JPEGs for Business. Keep the website's optimized originals untouched.
export const getStaticPaths = () => businessOffers.map(({ id, image }) => ({
  params: { id }, props: { image },
}));

export const GET: APIRoute<{ image: string }> = async ({ props }) => {
  const jpeg = await sharp('public' + props.image).rotate().flatten({ background: '#ffffff' })
    .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 88 }).toBuffer();
  return new Response(new Uint8Array(jpeg), { headers: { 'Content-Type': 'image/jpeg' } });
};
