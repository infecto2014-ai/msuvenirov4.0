import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve, relative, isAbsolute } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { legalVersion } from '../src/data/legal-version.mjs';
import { releaseFacts } from '../src/data/legal-config.mjs';

// Private deployment facts are kept outside version control. Shell settings take precedence.
try { process.loadEnvFile('.env.privacy.local'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }

function requireFacts() {
  const facts = releaseFacts(process.env);
  const missing = Object.entries(facts).filter(([, value]) => !value).map(([key]) => key);
  for (const key of ['OPERATOR_HOSTING', 'OPERATOR_PROCESSORS', 'LEGAL_ARCHIVE_DIR']) {
    if (!process.env[key]?.trim()) missing.push(key);
  }
  if (missing.length) throw new Error('Не заполнены данные оператора: ' + missing.join(', '));
}

export async function archiveDocuments(output, create) {
  requireFacts();
  const revision = legalVersion;
  const root = process.env.LEGAL_ARCHIVE_DIR;
  const relation = relative(process.cwd(), resolve(root));
  if (!isAbsolute(root) || !(relation.startsWith('..' + (process.platform === 'win32' ? '\\' : '/')) || isAbsolute(relation)))
    throw new Error('Архив должен находиться вне каталога сайта');
  const archive = join(root, revision);
  if (create) await mkdir(archive, { recursive: true, mode: 0o700 });
  for (const slug of ['privacy', 'consent', 'cookies', 'public-offer', 'requisites']) {
    const html = await readFile(join(output, slug + '.html'), 'utf8');
    const article = html.match(/<article\b[^>]*\bdata-legal-document\b[^>]*>[\s\S]*?<\/article>/)?.[0];
    if (!article?.includes(revision) || article.includes('Проект ·')) throw new Error('Не найдена редакция: ' + slug);
    const snapshot = article.replace(/ data-astro-cid-[\w-]+(?:="")?/g, '') + '\n';
    const path = join(archive, slug + '.html');
    if (create) {
      try { await writeFile(path, snapshot, { flag: 'wx', mode: 0o600 }); }
      catch (e) { if (e.code !== 'EEXIST') throw e; }
    }
    if (await readFile(path, 'utf8') !== snapshot) throw new Error('Текст отличается от архивной редакции: ' + slug);
  }
}

export function privacyRelease() {
  const preview = process.env.PRIVACY_PREVIEW === '1';
  return {
    name: 'privacy-release',
    hooks: {
      'astro:build:start': async () => {
        if (preview && process.env.PUBLIC_ORDER_INTAKE_ENABLED !== 'false') throw new Error('В тестовой сборке приём заявок должен быть закрыт');
        if (preview) return;
        requireFacts();
        if (process.env.PUBLIC_ORDER_INTAKE_ENABLED !== 'true' || process.env.PRIVACY_RELEASE_REVIEWED !== 'true')
          throw new Error('Нужны проверка инфраструктуры и разрешение оператора на приём заявок');
        const response = await fetch('https://msuvenirov.ru/api/orders/health', {
          redirect: 'error', signal: AbortSignal.timeout(8000),
        });
        const health = response.ok && await response.json();
        if (health.ready !== true || health.legalVersion !== legalVersion || health.retentionDays !== Number(process.env.ORDER_RETENTION_DAYS))
          throw new Error('Сервер заявок не подтвердил готовность, версию согласия и срок хранения');
      },
      'astro:build:done': async ({ dir }) => {
        if (!preview) await archiveDocuments(fileURLToPath(dir), false);
      },
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await archiveDocuments('preview-dist', true);
}
