import { useEffect, useState } from 'preact/hooks';
import Cart from './Cart';
import { rub } from '@/data/pricing';
import { appendCalculation, estimateTotal, getEstimate, ESTIMATE_EVENT, type EstimateItem } from '@/lib/estimate';
import { decodeEstimate, encodeEstimate, estimatePath, readSaved, savedKey } from '@/lib/shared-estimate';
import EstimateTools from './EstimateTools';

export default function EstimateLibrary() {
  const [code, setCode] = useState<string>();
  const [items, setItems] = useState<EstimateItem[]>([]);
  const [saved, setSaved] = useState<string[]>([]);
  const [error, setError] = useState('');
  const refresh = () => setSaved(readSaved());
  useEffect(() => {
    const update = () => setItems([...getEstimate()]);
    function load() {
      setCode(location.hash.slice(1));
      setError('');
      update();
      refresh();
    }
    load();
    window.addEventListener('hashchange', load);
    window.addEventListener('pageshow', load);
    window.addEventListener('storage', refresh);
    window.addEventListener(ESTIMATE_EVENT, update);
    return () => {
      window.removeEventListener('hashchange', load);
      window.removeEventListener('pageshow', load);
      window.removeEventListener('storage', refresh);
      window.removeEventListener(ESTIMATE_EVENT, update);
    };
  }, []);
  if (code === undefined) return <p role="status">Загружаем корзину…</p>;
  const rows = code ? decodeEstimate(code) : null;
  const total = (list: Omit<EstimateItem,'id'>[]) => list.every(i => i.note) ? 'По запросу'
    : (list.some(i => i.note || i.from) ? 'от ' : '') + rub(estimateTotal(list));
  function add() {
    if (!rows || !code) return;
    try {
      appendCalculation(rows);
      history.replaceState(history.state, '', location.pathname);
      setCode('');
      setError('');
      document.querySelector<HTMLElement>('.et-page h1')?.focus();
    } catch (e) { setError(e instanceof Error ? e.message : 'Не удалось добавить расчёт.'); }
  }
  function forget(entry: string) {
    try {
      localStorage.setItem(savedKey, JSON.stringify(readSaved().filter(item => item !== entry)));
      refresh();
    } catch { setError('Не удалось удалить вариант в этом браузере.'); }
  }
  return <div>
    {!code ? <Cart items={items} onSaved={refresh} /> : !rows ? <p role="alert">Ссылка неполная или вариант больше недоступен. Состав корзины не изменился. <a href="/smeta">Вернуться в корзину</a></p>
      : <section class="et-quote">
        <h2>Расчёт по ссылке</h2>
        <p>Мастерская сувениров · Калининград · msuvenirov.ru</p>
        <ol>{rows.map((row, i) => <li key={i}>
          <div><strong>{row.title}</strong><p>{row.details}</p><small>Тираж {row.qty}{!row.note && row.qty > 1 && Number.isInteger(row.unitPrice) && row.unitPrice * row.qty === row.total && row.calc?.product !== 'cal-pocket' ? ' × ' + rub(row.unitPrice) : ''}</small></div>
          <strong>{row.note ? 'По запросу' : (row.from ? 'от ' : '') + rub(row.total)}</strong>
        </li>)}</ol>
        <div class="et-total"><span>{rows.some(r => r.note) ? 'Рассчитанные позиции' : 'Итого'}</span><strong>{total(rows)}</strong></div>
        <p>Предварительная стоимость по текущему прайсу. Итог и срок подтвердит мастер. Макеты нужно приложить отдельно.</p>
        <div class="et-online">
          {items.length > 0 && <p>В корзине уже есть позиции. Расчёт добавится к ним, прежние файлы сохранятся.</p>}
          <div class="et-actions">
            <button type="button" class="et-primary" onClick={add}>Повторить заказ</button>
            <a href="/smeta">Вернуться в корзину</a>
          </div>
          <EstimateTools key={code} code={encodeEstimate(rows)} preview onSaved={refresh} />
        </div>
      </section>}
    {error && <p role="alert">{error}</p>}
    <section class="et-online et-saved">
      <h2>Сохранённые варианты</h2>
      {saved.length ? <ol>{saved.map((entry,i) => {
        const list = decodeEstimate(entry);
        return <li key={entry}>
          {list ? <a href={estimatePath(entry)} onClick={() => window.scrollTo(0,0)}>{list[0].title} · {list[0].qty}{list.length > 1 ? ' и ещё ' + (list.length - 1) : ''} · {total(list)} ↗</a> : <span>Вариант недоступен</span>}
          <button type="button" aria-label={'Удалить вариант ' + (i+1)} onClick={() => forget(entry)}>Удалить</button>
        </li>;
      })}</ol> : <p>Чтобы повторить заказ позже, сохраните расчёт в этом браузере перед отправкой заявки.</p>}
    </section>
  </div>;
}
