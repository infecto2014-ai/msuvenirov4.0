import { findProduct } from '@/data/pricing';

interface EditorVariant {
  model: string;
  category: 'gifts' | 'flyers';
  product: string;
  variant?: string;
  color?: string;
}

function finishes(product: string): EditorVariant[] {
  const choices = findProduct('gifts', product)!.options!.find(group => group.id === 'variant')!.choices;
  return choices.map(({ id }) => ({
    model: product === 'pennant' ? product : id.startsWith('tinsel-') ? 'ball-tinsel' : 'ball-colored',
    category: 'gifts', product, variant: id, color: id,
  }));
}

export const editorVariants: EditorVariant[] = [
  ...['keychain-acrylic', 'puzzle-a5', 'puzzle-a4', 'puzzle-a3', 'puzzle-heart', 'mousepad', 'ball']
    .map(model => ({ model, category: 'gifts' as const, product: model })),
  { model: 'stone-square', category: 'gifts', product: 'stone', variant: 'square-200x200' },
  { model: 'stone-arch', category: 'gifts', product: 'stone', variant: 'semicircle-200x200' },
  { model: 'stone-rectangle', category: 'gifts', product: 'stone', variant: 'rect-200x300' },
  ...finishes('pennant'), ...finishes('ball-metal'),
  { model: 'notebook-a5', category: 'flyers', product: 'notebook', variant: 'a5' },
  { model: 'notebook-a6', category: 'flyers', product: 'notebook', variant: 'a6' },
];
