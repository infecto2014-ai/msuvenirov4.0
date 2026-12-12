import { rub, type Product, type Quote, type Selection } from '@/data/pricing';
import { nextRun } from '@/lib/next-run';
import './CalculationSummary.css';

type PrintLine = { label: string; size: string; edit: () => void };
type Props = {
  quote?: Quote;
  product: Product;
  selection: Selection;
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

export default function CalculationSummary({ quote, product, selection, unit = { short: 'шт.', per: 'за штуку' },
  prints, onQuantity, editing, saved, onSeparate }: Props) {
  const price = quote && !quote.error ? quote : undefined;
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
      <div><b>{target} по {rub(next.unit)}</b>
        <span>Итого {rub(next.total)}{next.saving > 0 && <strong> · Экономия {rub(next.saving)}</strong>}</span>
      </div>
      <button type="button" onClick={() => onQuantity(next.qty)}>Выбрать {target}</button>
    </div>}
    {editing && <div class="calc-edit">
      <span>{saved ? 'Позиция в смете' : 'При оформлении заменим прежний расчёт в смете'}</span>
      <button type="button" onClick={onSeparate}>{saved ? 'Новая позиция' : 'Добавить отдельной строкой'}</button>
    </div>}
    <div class="calc-chat-slot" />
  </div>;
}
