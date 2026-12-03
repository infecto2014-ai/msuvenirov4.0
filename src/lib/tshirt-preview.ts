import { getImage } from 'astro:assets';
import front from '@/assets/tshirt/front.png';
import back from '@/assets/tshirt/back.png';

async function preview(src: ImageMetadata) {
  const image = await getImage({ src, format: 'webp', quality: 80, widths: [280, 420, 600], width: 420 });
  return { src: image.src, srcSet: image.srcSet.attribute.split(', '), width: src.width, height: src.height };
}

export async function tshirtPhotos() {
  const [frontPhoto, backPhoto] = await Promise.all([preview(front), preview(back)]);
  return { front: frontPhoto, back: backPhoto };
}
