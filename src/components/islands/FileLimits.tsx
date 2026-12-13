import { formatsLabel, MAX_FILES, MAX_FILE_MB, MAX_TOTAL_MB } from '@/lib/order-files';

import './CalculatorFiles.css';

export default function FileLimits() {
  return <details class="file-limits">
    <summary>Форматы и лимиты · до {MAX_FILES} файлов по {MAX_FILE_MB} МБ, всего до {MAX_TOTAL_MB} МБ</summary>
    <p>{formatsLabel()}.</p>
    <p>В общий лимит входят и файлы макетов из конструктора.</p>
  </details>;
}
