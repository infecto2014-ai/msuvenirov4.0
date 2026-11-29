import { editorUrl } from './editor-links';

export async function openMugPhoto(file: File) {
  const editor = new URL(editorUrl('mug'), location.href);
  const moduleUrl = new URL('editor-module/mug-photo.js', editor).href;
  const module = await import(/* @vite-ignore */ moduleUrl).catch(() => {
    throw new Error('Не удалось загрузить конструктор. Попробуйте ещё раз.');
  });
  const project: string = await module.saveMugPhoto(file);
  editor.searchParams.set('project', project);
  editor.searchParams.set('view', 'mug');
  location.assign(editor.href);
}
