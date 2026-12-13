import ObjectCalculator from '../objects/ObjectCalculator';
import { objectDetails } from '../objects/object-model';
import { findCategory, type Product, type Selection } from '@/data/pricing';
import './PaperCalc.css';

const catalog = findCategory('flyers')!.products;
const products = {
  notebooks: catalog.filter(product => product.id === 'notebook'),
  print: catalog.filter(product => product.id === 'flyers'),
  cards: findCategory('cards')!.products,
  wide: findCategory('wide')!.products,
};

function WidePreview(product: Product, selection: Selection) {
  const material = product.options![0].choices.find(choice => choice.id === selection.options.material)!;
  return <figure class="oc-figure wide-preview">
    <img src={`/img/print/wide-${material.id}.webp`} alt="" width="960" height="640" loading="lazy" />
    <figcaption>
      <div><strong>{objectDetails(product, selection)}</strong>
        <span>Пример оформления · {material.hint}</span>
      </div>
    </figcaption>
  </figure>;
}

function PaperPreview(product: Product, selection: Selection) {
  const notebook = product.id === 'notebook';
  const card = product.id === 'business-cards';
  const formatGroup = product.options?.find(group => group.id === (notebook ? 'variant' : 'format'));
  const format = formatGroup?.choices.find(choice => choice.id === selection.options[formatGroup.id]);
  const caption = objectDetails(product, selection);
  return <figure class="oc-figure paper-preview">
    <div class="paper-stage" aria-hidden="true">
      <div class="paper-sample" data-format={card ? 'card' : format?.id} data-notebook={notebook}
        data-double={card ? selection.options.variant === 's2' : selection.options.sides === 'd'}>
        <div class="paper-back"><i /></div>
        <div class="paper-face">
          {notebook && <div class="paper-wire" />}
          <img src="/img/logo.svg" alt="" width="186" height="49" loading="lazy" />
          <div class="paper-motif" />
          {format && <b>{format.id === 'euro' ? '1/3 А4' : format.label}</b>}
        </div>
      </div>
    </div>
    <figcaption>
      <div><strong>{caption || product.name}</strong>
        <span>{card ? '90 × 50 мм' : [format?.hint, 'Пример оформления'].filter(Boolean).join(' · ')}</span>
      </div>
    </figcaption>
  </figure>;
}

export default function PaperCalc({ section }: { section: keyof typeof products }) {
  if (section === 'wide') return <ObjectCalculator kind="wide" products={products.wide} preview={WidePreview} />;
  return <ObjectCalculator kind={section === 'cards' ? 'cards' : 'flyers'} products={products[section]} preview={PaperPreview} />;
}
