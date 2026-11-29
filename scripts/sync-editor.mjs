// node scripts/sync-editor.mjs <checkout of infecto2014-ai/konstruktor>
import { cp, access, mkdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

if (!process.argv[2]) throw new Error('Укажите путь к исходникам конструктора.');
const source = resolve(process.argv[2]);
await access(join(source, 'src/main.js'));
const dest = fileURLToPath(new URL('../public/editor-module/', import.meta.url));
await mkdir(dest, { recursive: true });
const names = ['src', 'styles'];
if (await access(join(source, 'assets')).then(() => true, error => {
  if (error.code === 'ENOENT') return false;
  throw error;
})) names.push('assets');
for (const name of names) {
  await cp(join(source, name), join(dest, name), { recursive: true });
}

