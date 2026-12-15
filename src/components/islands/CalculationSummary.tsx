import { DELIVERY_NOTE, rub, type Product, type Quote, type Selection } from '@/data/pricing';
import { site } from '@/data/site';
import EstimateTools from './EstimateTools';
import { encodeEstimate } from '@/lib/shared-estimate';
import { chatQuoteText } from '@/lib/chat-quote';
import type { EstimateItem } from '@/lib/estimate';
import { nextRun } from '@/lib/next-run';
import './CalculationSummary.css';

type PrintLine = { label: string; size: string; edit: () => void };
type Props = {
  quote?: Quote;
  product: Product;
  category: string;
  selection: Selection;
  chatQuote: Pick<EstimateItem, 'title' | 'details'>;
  unit?: { short: string; per: string };
  prints?: PrintLine[];
  onQuantity: (qty: number) => void;
  editing: boolean;
  saved: boolean;
  onSeparate: () => void;
};

export function printSizeHint(id: string) {
  return ({ a6: 'Небольшой логотип', a5: 'Небольшой рисунок', a4: 'Крупный принт', a3: 'Большой принт' } as Record<string, string>)[id];
}

export default function CalculationSummary({ quote, product, category, selection, unit = { short: 'шт.', per: 'за штуку' },
  chatQuote, prints, onQuantity, editing, saved, onSeparate }: Props) {
  const price = quote && !quote.error ? quote : undefined;
  const chatSummary = price && chatQuoteText({ ...chatQuote, qty: selection.qty, total: price.total, from: price.from }, unit.short);
  const code = price && encodeEstimate([{ ...chatQuote, qty: selection.qty, unitPrice: price.unit,
    total: price.total, calc: { cat: category, product: product.id, sel: selection } }]);
  const next = price && nextRun(product, selection, price);
  const target = next && next.qty.toLocaleString('ru-RU') + ' ' + unit.short;
  const lines = price?.breakdown.slice().sort((a, b) => (a.printIndex ?? -1) - (b.printIndex ?? -1));
  const perOrder = lines?.some(line => line.per === 'заказ');
  return <div class="calc-summary">
    {price && lines?.length ? <div class="calc-cost">
      <strong>{price.from ? 'Ориентировочная цена' : 'Цена'} {perOrder ? 'за тираж' : unit.per}</strong>
      <div class="calc-lines">
        {lines.map(({ label, amount, discount, printIndex }, i) => {
          const print = printIndex === undefined ? undefined : prints?.[printIndex];
          const content = <>
            <span>{print?.label ?? label}{print && <small>{print.size}</small>}</span>
            <span class="calc-price">
              {discount && <><mark>−{discount.percent}%</mark><s>{rub(discount.original)}</s></>}
              <b>{rub(amount)}</b>
              {print && <span aria-hidden="true">›</span>}
            </span>
          </>;
          return print
            ? <button class="calc-line" type="button" key={i} onClick={print.edit}>{content}</button>
            : <div class="calc-line" key={i}>{content}</div>;
        })}
      </div>
    </div> : null}
    {next && <div class="calc-next">
      <div><b>{target} по {next.unit * next.qty !== next.total ? '≈ ' : ''}{rub(next.unit)}</b>
        <span>Итого {rub(next.total)}{next.saving > 0 && <strong> · Экономия {rub(next.saving)}</strong>}</span>
      </div>
      <button type="button" onClick={() => onQuantity(next.qty)}>Выбрать {target}</button>
    </div>}
    {editing && <div class="calc-edit">
      <span>{saved ? 'Позиция в корзине' : 'Изменения заменят эту позицию в корзине'}</span>
      <button type="button" onClick={onSeparate}>{saved ? 'Новая позиция' : 'Добавить отдельной строкой'}</button>
    </div>}
    <details class="calc-terms">
      <summary>Срок, оплата и получение</summary>
      <p>{!price || price.from ? 'Итоговую стоимость уточним по заявке. ' : ''}
        Перед печатью согласуем макет, цену и срок. Если заказ нужен к определённому часу, укажите его в комментарии. Готовность подтвердим отдельно.</p>
      <p>Для частного заказа предоплата 50%, остаток при получении. Обычно изготовление занимает 1–3 рабочих дня после утверждения макета и предоплаты.</p>
      <p><a href="/korporativnym-klientam">Для организаций</a> выставляем счёт без НДС. Срок оплаты согласуем в договоре.</p>
      <p>Самовывоз — {site.address.place}, {site.address.street}. {site.hours}. <a href="/o-nas">Как добраться</a></p>
      <p>{DELIVERY_NOTE}</p>
      <p>Вопрос по готовому заказу? <a href={site.phoneHref}>Позвоните нам</a> или посмотрите <a href="/public-offer">раздел 5 оферты</a>.</p>
    </details>
    {code && <details class="et-toggle">
      <summary>Поделиться или сохранить расчёт</summary>
      <EstimateTools code={code} key={code} />
    </details>}
    <div class="calc-chat-slot" data-chat-quote={chatSummary} />
  </div>;
}
