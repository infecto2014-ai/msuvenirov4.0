import { useEffect, useId, useState } from 'preact/hooks';
import { FILES_EVENT, addOrderFiles, getOrderFiles, removeOrderFiles, restoreOrderFiles, type OrderAttachment } from '@/lib/estimate';
import { ACCEPT, validateFiles } from '@/lib/order';
import { fileExtension } from '@/lib/order-files';
import ArtworkResolution from './ArtworkResolution';
import FileLimits from './FileLimits';

export default function CalculatorFiles() {
  /** files attached right here; the order form gets the same list */
  const [files, setFiles] = useState<OrderAttachment[]>([]);
  const [fileError, setFileError] = useState('');
  const hintId = useId();
  const photos = files.filter(({ file }) => ['.jpg', '.jpeg', '.png', '.webp'].includes(fileExtension(file.name)));
  useEffect(() => {
    setFiles(getOrderFiles());
    const on = (e: Event) => setFiles([...(e as CustomEvent<OrderAttachment[]>).detail]);
    window.addEventListener(FILES_EVENT, on);
    void restoreOrderFiles().catch(() => setFileError('Не удалось открыть хранилище вложений браузера.'));
    return () => window.removeEventListener(FILES_EVENT, on);
  }, []);
  const attach = (fl: FileList | null) => {
    if (!fl || !fl.length) return;
    const incoming = Array.from(fl);
    const next = [...getOrderFiles().map(f => f.file), ...incoming];
    const err = validateFiles(next);
    setFileError(err ?? '');
    if (!err) void addOrderFiles(incoming).catch(() => setFileError('Файлы доступны в этой вкладке. Сохранить их после перезагрузки не удалось.'));
  };

  return (
    <div class="calc-files">
      <label class="calc-attach">
        <input
          type="file"
          multiple
          accept={ACCEPT}
          aria-describedby={hintId}
          class="visually-hidden"
          onChange={(e) => {
            attach((e.target as HTMLInputElement).files);
            (e.target as HTMLInputElement).value = '';
          }}
        />
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M21 11.5l-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9" />
        </svg>
        <span>{files.length ? 'Добавить ещё файл' : 'Прикрепить макет или фото'}</span>
      </label>
      <div class="calc-files-note" id={hintId}><FileLimits />Файлы сохраняются в этом браузере и будут отправлены с заявкой. Убрать файл можно крестиком рядом с его именем.</div>
      {fileError && (
        <p class="calc-files-err" role="alert">
          {fileError}
        </p>
      )}
      {files.length > 0 && (
        <ul class="calc-files-list" role="list">
          {files.map(f => (
            <li key={f.id}>
              <span>{f.file.name}</span>
              <button type="button" aria-label={`Убрать файл ${f.file.name}`} onClick={() => void removeOrderFiles([f]).catch(() => setFileError('Файл убран в этой вкладке. После перезагрузки он может появиться снова.'))}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      )}
      {photos.length > 0 && <ArtworkResolution files={photos} />}
    </div>
  );
}
