import { readFile } from 'node:fs/promises';

// Проверяем редакционный формат мастерской, а не произвольный Markdown.
export function validateLlms(text, canonicals) {
  const seen = new Set();
  let section = false;
  let needsLink = false;
  const lines = text.trimEnd().split('\n');
  for (const [index, line] of lines.entries()) {
    const fail = (reason) => { throw new Error('llms.txt:' + (index + 1) + ' — ' + reason); };
    if (/[<\uFFFD]/.test(line)) fail('HTML или повреждённая кодировка');
    if (index === 0 && !/^# \S/.test(line)) fail('нужно название мастерской');
    if (index === 1 && line) fail('после названия нужна пустая строка');
    if (index === 2 && !/^> \S/.test(line)) fail('нужно краткое описание');
    if (!line) continue;

    if (/^## \S/.test(line)) {
      if (needsLink) fail('предыдущий раздел пуст');
      section = true;
      needsLink = true;
    } else if (section) {
      const match = line.match(/^- \[([^\[\]]+)\]\((https:\/\/[^\s()?#]+)\): (\S.*)$/);
      if (!match || !match[1].trim()) fail('ожидается ссылка с названием и пояснением');
      const [, label, url, note] = match;
      if (/\[|https?:\/\//i.test(label + note)) fail('в пункте должна быть одна ссылка');
      if (!canonicals.has(url)) fail('нет доступной канонической страницы ' + url);
      if (seen.has(url)) fail('повторная ссылка ' + url);
      seen.add(url);
      needsLink = false;
      continue;
    } else if (index > 2 && /^(#|>|- )/.test(line)) {
      fail('ожидается абзац или раздел ##');
    }
    if (/\[|https?:\/\//i.test(line)) {
      fail('ссылки допускаются только в списках разделов');
    }
  }
  if (!section || needsLink) throw new Error('llms.txt:' + lines.length + ' — нужен раздел со ссылками');
}

export async function readLlms(pages) {
  const source = await readFile(new URL('../src/data/llms.txt', import.meta.url), 'utf8');
  const text = source.replaceAll('\r\n', '\n').trimEnd() + '\n';
  validateLlms(text, new Set(pages.map(page => page.canonical)));
  return text;
}
