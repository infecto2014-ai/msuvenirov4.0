import { readFile, writeFile, mkdir, rm, stat } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
import sharp from 'sharp';

// Usage: node scripts/prepare-portfolio.mjs "<directory with the owner's originals>"
const sourceDirectory = process.argv[2];
assert(sourceDirectory, 'Specify the directory containing original photographs');
const records = JSON.parse(await readFile('src/data/portfolio-sources.json', 'utf8'));
const dimensions = JSON.parse(await readFile('src/data/portfolio-images.json', 'utf8'));
for (const directory of ['public/portfolio', 'public/portfolio/scroll', 'public/portfolio/gallery', 'public/portfolio/small']) await mkdir(directory, { recursive: true });
async function smallPreview(input, file, width) {
  if (width <= 448) return;
  const preview = join('public/portfolio/small', file);
  const { size } = await sharp(input).rotate().resize(448).webp({ quality: 94, effort: 6, smartSubsample: true }).toFile(preview);
  const full = await stat(join('public/portfolio', file));
  const scroll = await stat(join('public/portfolio/scroll', file));
  if (size >= Math.min(full.size, scroll.size)) await rm(preview);
}
for (const work of records) {
  const file = work.src.split('/').pop();
  const input = resolve(sourceDirectory, work.source);
  // Encode each size directly from the original; keep small originals at their real resolution.
  const full = await sharp(input).rotate().resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 94, effort: 6, smartSubsample: true }).toFile(join('public/portfolio', file));
  dimensions[file] = [full.width, full.height];
  await sharp(input).rotate().resize({ width: 640, withoutEnlargement: true })
    .webp({ quality: 90, effort: 6 }).toFile(join('public/portfolio/scroll', file));
  await smallPreview(input, file, full.width);
  const wide = ['constructivism-hoodie.webp', 'black-cap-with-crest.webp'].includes(file);
  const homeWidths = work.homeRank && work.homeRank <= 6 ? (wide ? [256, 480, 768, 960] : [256, 480, 960]) : [];
  for (const width of homeWidths.filter(width => width < full.width)) {
    await sharp(input).rotate().resize({ width, withoutEnlargement: true })
      .webp({ quality: 92, effort: 6 }).toFile(join('public/portfolio/gallery', file.replace('.webp', `-${width}.webp`)));
  }
}
await writeFile('src/data/portfolio-images.json', JSON.stringify(dimensions, null, 2) + '\n');
// Keep older works without supplied replacements, with the same preview sizing contract.
const refreshed = new Set(records.map(work => work.src.split('/').pop()));
for (const file of Object.keys(dimensions).filter(file => !refreshed.has(file))) {
  await sharp(join('public/portfolio', file)).resize({ width: 640, withoutEnlargement: true })
    .webp({ quality: 90, effort: 6 }).toFile(join('public/portfolio/scroll', file));
  await smallPreview(join('public/portfolio', file), file, dimensions[file][0]);
}
console.log(`Prepared ${records.length} photographs from the original files`);
