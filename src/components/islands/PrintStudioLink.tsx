import './PrintStudioLink.css';

const products = {
  'tshirt-unisex': { photo: '/img/constructor/tshirt.webp', title: 'Примерьте принт на футболку' },
  hoodie: { photo: '/img/constructor/hoodie.webp', title: 'Примерьте принт на худи' },
  shopper: { photo: '/img/constructor/shopper.webp', title: 'Примерьте принт на шоппер' },
  mug: { photo: '/img/constructor/mug.webp', title: 'Примерьте рисунок на кружку' },
};

export default function PrintStudioLink({ product, href, remember }: { product: string; href: string | false | null; remember: () => object }) {
  const entry = Object.prototype.hasOwnProperty.call(products, product) && products[product as keyof typeof products];
  if (!href || !entry) return null;
  return <a class="print-studio-link" href={href} onClick={() => {
    history.replaceState({ ...history.state, ...remember() }, '');
  }}>
    <img src={entry.photo} width="144" height="110" loading="lazy" decoding="async" alt="" />
    <span class="print-studio-copy"><strong>{entry.title}</strong>
      <span>Открыть конструктор <span aria-hidden="true">↗</span></span>
    </span>
  </a>;
}
