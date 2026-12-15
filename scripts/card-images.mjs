import { mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

export function cardImages() {
  return {
    name: 'workshop-card-images',
    hooks: {
      'astro:build:done': async ({ dir }) => {
        const output = fileURLToPath(dir);
        for (const { list, source, widths } of [
          { list: 'img/price', source: 'img/price', widths: [160, 320] },
          { list: 'portfolio/small', source: 'portfolio', widths: [240] },
        ]) {
          const files = (await readdir(join(output, list)))
            .filter(name => name.endsWith('.webp') && (list !== 'img/price' || !name.startsWith('cover-')));
          for (const width of widths) {
            const dest = join(output, source, String(width));
            await mkdir(dest, { recursive: true });
            // Read the full photo and limit the number of encodes in flight.
            for (let i = 0; i < files.length; i += 4) {
              await Promise.all(files.slice(i, i + 4).map(file =>
                sharp(join(output, source, file))
                  .resize({ width, withoutEnlargement: true })
                  .webp({ quality: 84 })
                  .toFile(join(dest, file))));
            }
          }
        }
      },
    },
  };
}
