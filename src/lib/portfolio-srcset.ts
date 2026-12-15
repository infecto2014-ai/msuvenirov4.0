import { statSync } from 'node:fs';
import { join } from 'node:path';
import dimensions from '@/data/portfolio-images.json';

/** Card previews use the published photo at higher display densities. */
export function portfolioSrcset(src: string) {
  const file = src.split('/').pop()!;
  const size = dimensions[file as keyof typeof dimensions];
  if (!size) return undefined;
  const [width] = size;
  const candidates = [`${src} ${width}w`];
  let bytes = statSync(join('public', src)).size;
  for (const [directory, pixels] of [['scroll', 640], ['small', 448]] as const) {
    if (pixels >= width) continue;
    const url = `/portfolio/${directory}/${file}`;
    const preview = statSync(join('public', url), { throwIfNoEntry: false });
    if (preview && preview.size < bytes) {
      candidates.unshift(`${url} ${pixels}w`);
      bytes = preview.size;
    }
  }
  if (import.meta.env.PROD && width > 240 && statSync(join('public/portfolio/small', file), { throwIfNoEntry: false })) {
    candidates.unshift(`/portfolio/240/${file} 240w`);
  }
  return candidates.join(', ');
}
