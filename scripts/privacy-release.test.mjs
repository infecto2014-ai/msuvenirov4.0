import { afterEach, expect, test, vi } from 'vitest';
import { mkdtemp, readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { legalVersion } from '../src/data/legal-version.mjs';
import { archiveDocuments, privacyRelease } from './privacy-release.mjs';

let root;
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  if (root) await rm(root, { recursive: true, force: true });
  root = undefined;
});

test('рабочая сборка требует подтверждения оператора и совместимого сервера', async () => {
  vi.stubEnv('PRIVACY_PREVIEW', '');
  vi.stubEnv('OPERATOR_POSTAL_ADDRESS', 'тестовый адрес');
  vi.stubEnv('OPERATOR_HOSTING', 'тестовый сервер');
  vi.stubEnv('OPERATOR_PROCESSORS', 'тестовый получатель');
  vi.stubEnv('ORDER_RETENTION_DAYS', '30');
  vi.stubEnv('LEGAL_ARCHIVE_DIR', tmpdir());
  vi.stubEnv('PUBLIC_ORDER_INTAKE_ENABLED', 'true');
  vi.stubEnv('PRIVACY_RELEASE_REVIEWED', '');
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const start = privacyRelease().hooks['astro:build:start'];
  await expect(start()).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();
  vi.stubEnv('PRIVACY_RELEASE_REVIEWED', 'true');
  fetch.mockResolvedValueOnce(Response.json({ ready: true, legalVersion: 'other', retentionDays: 30 }));
  await expect(start()).rejects.toThrow();
  fetch.mockResolvedValueOnce(Response.json({ ready: true, legalVersion, retentionDays: 30 }));
  await expect(start()).resolves.toBeUndefined();
});

test('архив сохраняет исходную редакцию и отклоняет изменения под тем же номером', async () => {
  root = await mkdtemp(join(tmpdir(), 'privacy-docs-'));
  const output = join(root, 'html');
  const archive = join(root, 'archive');
  await mkdir(output);
  vi.stubEnv('LEGAL_ARCHIVE_DIR', archive);
  vi.stubEnv('OPERATOR_POSTAL_ADDRESS', 'тестовый адрес');
  vi.stubEnv('OPERATOR_HOSTING', 'тестовый сервер');
  vi.stubEnv('OPERATOR_PROCESSORS', 'тестовый получатель');
  vi.stubEnv('ORDER_RETENTION_DAYS', '30');
  const doc = '<article data-legal-document>Редакция ' + legalVersion + '</article>';
  for (const name of ['privacy', 'consent', 'cookies', 'public-offer', 'requisites']) await writeFile(join(output, name + '.html'), doc);
  await archiveDocuments(output, true);
  vi.stubEnv('PRIVACY_PREVIEW', '');
  const done = privacyRelease().hooks['astro:build:done'];
  await done({ dir: pathToFileURL(output) });
  await writeFile(join(output, 'consent.html'), doc.replace('Редакция', 'Изменение'));
  await expect(done({ dir: pathToFileURL(output) })).rejects.toThrow();
  await expect(archiveDocuments(output, true)).rejects.toThrow();
  expect(await readFile(join(archive, legalVersion, 'consent.html'), 'utf8')).toBe(doc + '\n');
});
