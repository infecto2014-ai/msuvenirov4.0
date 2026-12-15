import { useEffect, useState } from 'preact/hooks';
import { inspectSize, printLimitAt300Dpi, printWidth } from '@/lib/artwork-size';
import type { OrderAttachment } from '@/lib/estimate';

type Dimensions = { width: number; height: number };
const format = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
function printLimit({ width, height }: Dimensions) {
  const maxWidth = printLimitAt300Dpi(width);
  const maxHeight = printLimitAt300Dpi(height);
  return maxWidth && maxHeight
    ? 'До ' + format.format(maxWidth) + ' × ' + format.format(maxHeight) + ' см при 300 dpi.'
    : 'При 300 dpi одна из сторон будет меньше 0,1 см.';
}
const verdicts = {
  ok: 'Отличное разрешение для печати.',
  mid: 'Допустимое разрешение для печати.',
  low: 'Низкое разрешение. Уменьшите ширину печати или выберите изображение с большим разрешением.',
};

export default function ArtworkResolution({ files }: { files: OrderAttachment[] }) {
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const [widthInput, setWidthInput] = useState('');
  const [read, setRead] = useState<{ file: File; size: Dimensions | null }>();
  const selected = files.find(item => item.id === selectedId) ?? files[0];
  const file = selected.file;

  useEffect(() => {
    if (!open) return;
    const url = URL.createObjectURL(file);
    const image = new Image();

    const finish = (size: Dimensions | null) => {
      URL.revokeObjectURL(url);
      setRead({ file, size });
    };
    image.onload = () => finish(image.naturalWidth && image.naturalHeight
      ? { width: image.naturalWidth, height: image.naturalHeight }
      : null);
    image.onerror = () => finish(null);
    image.src = url;

    return () => {
      image.onload = image.onerror = null;
      image.removeAttribute('src');
      URL.revokeObjectURL(url);
    };
  }, [open, file]);

  const dimensions = read?.file === file ? read.size : undefined;
  const width = printWidth(widthInput);
  const result = dimensions && width !== undefined
    ? inspectSize(dimensions.width, dimensions.height, width)
    : undefined;

  return (
    <details class="file-limits calc-artwork" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>Проверить разрешение фото</summary>
      {files.length > 1 && (
        <label>
          Фото
          <select value={selected.id} onChange={event => setSelectedId(event.currentTarget.value)}>
            {files.map(item => <option key={item.id} value={item.id}>{item.file.name}</option>)}
          </select>
        </label>
      )}
      <label>
        Ширина печати, см
        <input type="text" inputMode="decimal" value={widthInput}
          onInput={event => setWidthInput(event.currentTarget.value)} />
      </label>
      <div aria-live="polite">
        {open && dimensions === undefined && <p>Читаем размеры изображения…</p>}
        {dimensions === null && <p>Не удалось прочитать размеры изображения.</p>}
        {dimensions && (
          <p>{dimensions.width} × {dimensions.height} пикс. {printLimit(dimensions)}</p>
        )}
        {widthInput.trim() && width === undefined && <p>Введите ширину от 0,1 до 100 см с точностью до одного знака после запятой.</p>}
        {result && width !== undefined && <p>{result.dpi} dpi при размере {format.format(width)} × {format.format(result.height)} см. {verdicts[result.level]}</p>}
      </div>
      <p>Окончательное качество печати проверит мастер.</p>
    </details>
  );
}
