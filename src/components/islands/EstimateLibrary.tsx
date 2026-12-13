import { useEffect, useState } from 'preact/hooks';
import { rub } from '@/data/pricing';
import { appendCalculation, estimateTotal, getEstimate, openOrder, ESTIMATE_EVENT, type EstimateItem } from '@/lib/estimate';
import { decodeEstimate, encodeEstimate, estimatePath, readSaved, savedKey } from '@/lib/shared-estimate';
import EstimateTools from './EstimateTools';

export default function EstimateLibrary() {
  const [code, setCode] = useState('');
  const [items, setItems] = useState<EstimateItem[]>([]);
  const [saved, setSaved] = useState<string[]>([]);
  const [added, setAdded] = useState(false);
  const [error, setError] = useState('');
  const refresh = () => setSaved(readSaved());
  useEffect(() => {
    const update = () => { const current = getEstimate(); setItems([...current]); if (!current.length) setAdded(false); };
    function load() {
      setCode(location.hash.slice(1));
      setAdded(false);
      setError('');
      update();
      refresh();
    }
    load();
    window.addEventListener('hashchange', load);
    window.addEventListener('pageshow', refresh);
    window.addEventListener('storage', refresh);
    window.addEventListener(ESTIMATE_EVENT, update);
    return () => {
      window.removeEventListener('hashchange', load);
      window.removeEventListener('pageshow', refresh);
      window.removeEventListener('storage', refresh);
      window.removeEventListener(ESTIMATE_EVENT, update);
    };
  }, []);
  const rows = code ? decodeEstimate(code) : items;
  const total = (list: Omit<EstimateItem,'id'>[]) => list.every(i => i.note) ? 'По запросу'
    : (list.some(i => i.note || i.from) ? 'от ' : '') + rub(estimateTotal(list));
  function add() {
    if (!rows || added) return;
    try {
      appendCalculation(rows);
      setAdded(true);
      setError('');
      openOrder();
    } catch (e) { setError(e instanceof Error ? e.message : 'Не удалось добавить расчёт.'); }
  }
  function forget(entry: string) {
    try {
      localStorage.setItem(savedKey, JSON.stringify(readSaved().filter(item => item !== entry)));
      refresh();
    } catch { setError('Не удалось удалить вариант в этом браузере.'); }
  }
  return <div>
    {!rows ? <p role="alert">Ссылка неполная или вариант больше недоступен. Состав вашей сметы не изменился.</p>
      : rows.length ? <section class="et-quote">
        <h2>{code ? 'Расчёт по ссылке' : 'Текущая смета'}</h2>
        <p>Мастерская сувениров · Калининград · msuvenirov.ru</p>
        <ol>{rows.map((row, i) => <li key={i}>
          <div><strong>{row.title}</strong><p>{row.details}</p><small>Тираж {row.qty}{!row.note && row.qty > 1 && row.calc?.product !== 'cal-pocket' ? ' × ' + rub(row.unitPrice) : ''}</small></div>
          <strong>{row.note ? 'По запросу' : (row.from ? 'от ' : '') + rub(row.total)}</strong>
        </li>)}</ol>
        <div class="et-total"><span>{rows.some(r => r.note) ? 'Рассчитанные позиции' : 'Итого'}</span><strong>{total(rows)}</strong></div>
        <p>Предварительная стоимость по текущему прайсу. Итог и срок подтвердит мастер. Макеты нужно приложить отдельно.</p>
        <div class="et-online">
          {code && !added && items.length > 0 && <p>В вашей смете уже есть позиции. Расчёт добавится к ним, прежние файлы сохранятся.</p>}
          <div class="et-actions">
            {code && !added ? <button type="button" class="et-primary" onClick={add}>Добавить в смету и изменить тираж</button>
              : <button type="button" class="et-primary" onClick={() => openOrder()}>Открыть смету и оформить заявку</button>}
            {code && <a href="/smeta">Моя смета</a>}
          </div>
          <EstimateTools key={code || encodeEstimate(items) || ''} code={encodeEstimate(rows)} preview onSaved={refresh} />
        </div>
      </section> : <p>Выберите изделие и добавьте его в смету, чтобы сохранить расчёт или отправить ссылку.</p>}
    {error && <p role="alert">{error}</p>}
    <section class="et-online">
      <h2>Сохранённые варианты</h2>
      {saved.length ? <ol>{saved.map((entry,i) => {
        const list = decodeEstimate(entry);
        return <li key={entry}>
          {list ? <a href={estimatePath(entry)} onClick={() => window.scrollTo(0,0)}>{list[0].title} · {list[0].qty}{list.length > 1 ? ' и ещё ' + (list.length - 1) : ''} · {total(list)} ↗</a> : <span>Вариант недоступен</span>}
          <button type="button" aria-label={'Удалить вариант ' + (i+1)} onClick={() => forget(entry)}>Удалить</button>
        </li>;
      })}</ol> : <p>Здесь появятся варианты, которые вы сохраните в этом браузере.</p>}
      <div class="et-actions"><a href="/#print-series">Выбрать изделие ↗</a><a href="/price">Цены</a></div>
    </section>
  </div>;
}
