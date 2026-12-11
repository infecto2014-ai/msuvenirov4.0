import { MAX_FILE_MB, MAX_TOTAL_MB } from './order-files';

// ZIP in store mode keeps the prepared JPEG/PNG/WebP bytes and their resolution.
export async function letterPhotoArchives(sources: string[], position: number): Promise<File[]> {
  if (!sources.length) return [];
  const { zipSync } = await import('fflate');
  const limit = MAX_FILE_MB * 1024 * 1024;
  const files: File[] = [];
  let entries: Record<string, Uint8Array> = {};
  let size = 22; // end of the ZIP central directory
  let total = 0;
  function finish() {
    // A retry of the same order must have the same server fingerprint.
    const zip = zipSync(entries, { level: 0, mtime: new Date(2000, 0, 1) });
    files.push(new File([zip], `Фото для букв — позиция ${position}, часть ${files.length + 1}.zip`, { type: 'application/zip' }));
    entries = {};
    size = 22;
  }
  for (const [index, source] of sources.entries()) {
    const mime = /^data:image\/(jpeg|png|webp);base64,/i.exec(source);
    if (!mime) throw new Error('Не удалось прочитать фотографию для букв.');
    const extension = mime[1].toLowerCase().replace('jpeg', 'jpg');
    const name = `photo-${String(index + 1).padStart(2, '0')}.${extension}`;
    const base64 = source.slice(mime[0].length);
    const bytes = Math.floor(base64.length * .75) - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0);
    // Two ZIP headers per entry, with the ASCII filename in each.
    const entrySize = bytes + 76 + 2 * name.length;
    if (entrySize + 22 > limit) throw new Error(`Фото № ${index + 1} не помещается в архив до ${MAX_FILE_MB} МБ. Уменьшите снимок в макете.`);
    total += entrySize;
    if (total > MAX_TOTAL_MB * 1024 * 1024) throw new Error(`Фотографии превышают ${MAX_TOTAL_MB} МБ. Уменьшите снимки или разделите смету.`);
    if (size + entrySize > limit) finish();
    const binary = atob(base64);
    if (!binary.length) throw new Error('В макете есть пустая фотография для букв.');
    const data = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) data[i] = binary.charCodeAt(i);
    entries[name] = data;
    size += entrySize;
  }
  finish();
  return files;
}
