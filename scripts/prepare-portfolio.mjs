import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
import sharp from 'sharp';

// Usage: node scripts/prepare-portfolio.mjs "<directory with the owner's originals>"
const sourceDirectory = process.argv[2];
assert(sourceDirectory, 'Specify the directory containing original photographs');
const records = JSON.parse(await readFile('src/data/portfolio-sources.json', 'utf8'));
const dimensions = JSON.parse(await readFile('src/data/portfolio-images.json', 'utf8'));
for (const directory of ['public/portfolio', 'public/portfolio/scroll', 'public/portfolio/gallery']) await mkdir(directory, { recursive: true });
for (const work of records) {
  const file = work.src.split('/').pop();
  const input = resolve(sourceDirectory, work.source);
  // Encode each size directly from the original; keep small originals at their real resolution.
  const full = await sharp(input).rotate().resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 94, effort: 6, smartSubsample: true }).toFile(join('public/portfolio', file));
  dimensions[file] = [full.width, full.height];
  await sharp(input).rotate().resize({ width: 640, withoutEnlargement: true })
    .webp({ quality: 90, effort: 6 }).toFile(join('public/portfolio/scroll', file));
  const homeWidths = work.homeRank && work.homeRank <= 6 ? [256, 480, 960] : [];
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
}
console.log(`Prepared ${records.length} photographs from the original files`);
