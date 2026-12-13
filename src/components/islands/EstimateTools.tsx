import { useState } from 'preact/hooks';
import { trackGoal } from '@/lib/analytics';
import { estimatePath, readSaved, savedKey } from '@/lib/shared-estimate';
import './EstimateTools.css';

export default function EstimateTools({ code, preview = false, onSaved }: {
  code: string | null; preview?: boolean; onSaved?: () => void;
}) {
  const [message, setMessage] = useState('');
  const [manual, setManual] = useState('');
  if (!code) return <p class="et-note">Не удалось повторить все позиции по прайсу. Проверьте тираж и параметры. Проекты конструктора можно скачать в редакторе.</p>;
  const link = () => new URL(estimatePath(code), location.origin).href;
  const share = async (native: boolean) => {
    setManual('');
    setMessage('');
    try {
      if (native && navigator.share) await navigator.share({ title: 'Расчёт мастерской сувениров', url: link() });
      else {
        await navigator.clipboard.writeText(link());
        setMessage('Ссылка скопирована. Отправьте её в удобном мессенджере.');
      }
      trackGoal('estimate_share');
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return;
      setManual(link());
      setMessage('Скопируйте ссылку из поля ниже.');
    }
  };
  const save = () => {
    try {
      const all = readSaved().filter(entry => entry !== code);
      if (all.length >= 10) return setMessage('Сохранено 10 вариантов. Удалите ненужный в «Моих расчётах».');
      localStorage.setItem(savedKey, JSON.stringify([code, ...all]));
      onSaved?.();
      setMessage('Расчёт сохранён в этом браузере. Он останется после отправки заявки.');
    } catch { setMessage('Сохранение недоступно. Скопируйте ссылку.'); }
  };
  return <div class="et-tools">
    <p class="et-note">Только изделия, параметры и тираж. Без файлов, макетов, контактов и комментариев. При открытии цена пересчитывается.</p>
    <div class="et-actions">
      <button type="button" onClick={() => share(true)}>Поделиться</button>
      <button type="button" onClick={() => share(false)}>Копировать ссылку</button>
      <button type="button" onClick={save}>Сохранить вариант</button>
      {preview ? <button type="button" onClick={() => window.print()}>Печать / PDF</button>
        : <a href={estimatePath(code)} target="_blank" rel="noopener">Печать / PDF ↗</a>}
      {!preview && <a href="/smeta" target="_blank" rel="noopener">Мои расчёты ↗</a>}
    </div>
    {message && <p class="et-note" role="status">{message}</p>}
    {manual && <input readOnly aria-label="Ссылка на расчёт" value={manual} onFocus={e => e.currentTarget.select()} />}
  </div>;
}
