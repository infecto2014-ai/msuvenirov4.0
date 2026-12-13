export const MAX_FILES = 10;
export const previewName = (designKey: string) => 'preview-' + designKey + '.jpg';
export const MAX_FILE_MB = 20;
export const MAX_TOTAL_MB = 50;
export const IMAGE_ACCEPT = '.png,.jpg,.jpeg,.webp,.heic,.tif,.tiff';
export const ACCEPT = IMAGE_ACCEPT + ',.pdf,.ai,.eps,.cdr,.psd,.zip,.rar,.7z,.docx,.xlsx,.txt';

export const formatsLabel = (imagesOnly = false) =>
  (imagesOnly ? IMAGE_ACCEPT : ACCEPT).replaceAll('.', '').toUpperCase().split(',').join(', ');

export const fileExtension = (name: string) => name.slice(name.lastIndexOf('.')).toLowerCase();

export const validateFiles = (files: File[], imagesOnly = false): string | null => {
  if (files.length > MAX_FILES) return `Можно прикрепить не больше ${MAX_FILES} файлов.`;
  const allowed = (imagesOnly ? IMAGE_ACCEPT : ACCEPT).split(',');
  for (const file of files) {
    if (!allowed.includes(fileExtension(file.name))) return `Этот формат не поддерживается. Подойдут ${formatsLabel(imagesOnly)}.`;
    if (file.size === 0) return 'Пустой файл нельзя прикрепить.';
    if (file.size > MAX_FILE_MB * 1024 * 1024) return `Размер одного файла не должен превышать ${MAX_FILE_MB} МБ.`;
  }
  const total = files.reduce((size, file) => size + file.size, 0);
  if (total > MAX_TOTAL_MB * 1024 * 1024) return `Общий размер файлов больше ${MAX_TOTAL_MB} МБ.`;
  return null;
};
