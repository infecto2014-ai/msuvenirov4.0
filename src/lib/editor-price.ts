import { defaultSelection, dtfPrint, findProduct } from '@/data/pricing';
import { editorVariants } from './editor-catalog';

interface Application { id: string; name?: string; x: number; y: number; w: number; h: number }

export interface Placement {
  sideId: string; areaId: string; sideTitle: string; areaTitle: string;
  x: number; y: number; w: number; h: number; zoneW: number; zoneH: number;
  fileName: string; dpi: number | null; proofOnly?: boolean;
  applications?: Application[];
  objects: { label: string; x: number; y: number; w: number; h: number; rotation: number; group?: string | null; placement?: string }[];
}

export interface EditorDoc {
  id: string; productId: string; color: string | null; name?: string;
  order: { size?: string | null; quantity: number };
  elements?: { type: string; layout?: string }[];
}

export interface EditorQuoteInput {
  doc: Pick<EditorDoc, 'productId' | 'color'>;
  quantity: number;
  placements: (Pick<Placement, 'w' | 'h' | 'applications' | 'proofOnly'> & { areaId?: string; sideId?: string })[];
}

const formatSize = Object.entries(dtfPrint).map(([id, format]) => ({
  id, label: format.label, mm: format.size.replace(' см', '').split('×').map(cm => Number(cm.replace(',', '.')) * 10),
}));

const textileModels: Record<string, string> = { tshirt: 'tshirt-unisex', hoodie: 'hoodie', shopper: 'shopper', cap: 'cap' };

export function calculatorPrintReference(model: string, color: string | null, quantity: number, formats: string[]) {
  if (!formats.length || !Object.hasOwn(textileModels, model) || !color ||
    !Number.isSafeInteger(quantity) || quantity < 1) return null;
  const product = findProduct('textile', textileModels[model])!;
  if (!product.options?.find(group => group.id === 'color')?.choices.some(choice => choice.id === color)) return null;
  const sel = defaultSelection(product);
  sel.qty = quantity;
  sel.options.color = color;
  const labels = [];
  for (const [i, id] of formats.entries()) {
    const group = product.options?.find(g => g.id === 'print' + (i + 1));
    const choice = group?.choices.find(c => c.id === id && id !== 'none');
    if (!group || !choice) return null;
    sel.options[group.id] = id;
    labels.push(choice.label);
  }
  const quote = quantity <= product.qty.max ? product.quote(sel) : null;
  return { productId: model, formats: labels.join(' + '), quantity, total: quote && !quote.error ? quote.total : null };
}

export function editorQuote({ doc, quantity, placements }: EditorQuoteInput) {
  const mug = doc.productId === 'mug' || doc.productId === 'mug-chameleon';
  const textile = Object.hasOwn(textileModels, doc.productId) && textileModels[doc.productId];
  const variant = editorVariants.find(item => item.model === doc.productId && (!item.color || item.color === doc.color));
  if (variant?.product === 'notebook' && (!placements.length || placements.some(p => p.sideId !== 'front'))) return null;
  const product = mug ? findProduct('mugs', 'mug') : textile ? findProduct('textile', textile)
    : variant ? findProduct(variant.category, variant.product)
    : doc.productId === 'magnet' ? findProduct('magnets', 'magnet-acrylic')
    : doc.productId === 'pillow' && placements.length === 1 ? findProduct('gifts', 'pillow') : undefined;
  if (!product || !Number.isSafeInteger(quantity) || quantity < product.qty.min || quantity > product.qty.max) return null;
  const sel = { ...defaultSelection(product), qty: quantity };
  const printSizes: { w: number; h: number; format: string }[] = [];
  if (variant?.variant) {
    sel.options.variant = variant.variant;
  } else if (mug) {
    sel.options.variant = doc.productId === 'mug' ? 'white' : 'chameleon';
  } else if (doc.productId === 'magnet') {
    sel.options.variant = 'r10570';
  } else if (textile) {
    if (!product.options?.find(group => group.id === 'color')?.choices.some(choice => choice.id === doc.color)) return null;
    sel.options.color = doc.color!;
    const prints = product.options!.filter(group => /^print\d+$/.test(group.id));
    const applications = placements.flatMap(p => (p.applications?.length ? p.applications : [p])
      .map(({ w, h }) => ({ w, h, areaId: p.areaId, proofOnly: p.proofOnly })));
    if (!applications.length || applications.length > prints.length) return null;
    for (const [index, { w, h, areaId, proofOnly }] of applications.entries()) {
      const short = Math.min(w, h), long = Math.max(w, h);
      const format = formatSize.find(({ id, mm }) => short > 0 && short <= mm[0] + 1e-6 && long <= mm[1] + 1e-6 &&
        prints[index].choices.some(choice => choice.id === id));
      if (!format || (doc.productId === 'tshirt' && areaId?.includes('sleeve') && format.id !== 'a6')) return null;
      sel.options[prints[index].id] = format.id;
      if (!proofOnly) printSizes.push({ w, h, format: format.label });
    }
  }
  const quote = product.quote(sel);
  return quote.error ? null : {
    // Only catalogue values can be used to repeat the estimate, never editor content.
    calc: { cat: mug ? 'mugs' : textile ? 'textile' : variant?.category ?? (doc.productId === 'magnet' ? 'magnets' : 'gifts'), product: product.id, sel },
    perItem: quote.unit, total: quote.total, quantity, approx: true, printSizes,
    lines: quote.breakdown.map(line => ({ title: line.label, price: line.amount })),
  };
}

export const editorPriceFields = (input: EditorQuoteInput) => {
  const quote = editorQuote(input);
  return quote ? { unitPrice: quote.perItem, total: quote.total, note: undefined }
    : { unitPrice: 0, total: 0, note: 'Стоимость этого варианта уточнит мастер' };
};

