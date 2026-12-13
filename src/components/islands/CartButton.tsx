import { useEffect, useState } from 'preact/hooks';

export default function CartButton({ class: className, disabled, editingId, saved, save }: {
  class?: string;
  disabled: boolean;
  editingId: string;
  saved: boolean;
  save: () => void;
}) {
  const [fromCart, setFromCart] = useState<string>();
  useEffect(() => setFromCart(new URLSearchParams(location.search).get('edit') ?? ''), []);
  const returning = !!editingId && editingId === fromCart;
  function click() {
    if (!saved) save();
    if (returning) location.replace('/smeta');
    else if (saved) location.assign('/smeta');
  }
  return <button type="button" class={className} disabled={disabled || fromCart === undefined} onClick={click}>
    <span aria-live="polite">{saved ? 'В корзине ↗' : returning ? 'Сохранить' : editingId ? 'Обновить' : 'В корзину'}</span>
  </button>;
}
