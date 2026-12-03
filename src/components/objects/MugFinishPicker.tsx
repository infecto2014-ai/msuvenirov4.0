import { useEffect, useRef } from 'preact/hooks';
import type { OptionGroup } from '@/data/pricing';

type Props = { group: OptionGroup; value: string | string[]; onChange: (value: string) => void };

export default function MugFinishPicker({ group, value, onChange }: Props) {
  const menu = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);

  function close() {
    if (menu.current) menu.current.open = false;
    trigger.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    function dismiss(event: PointerEvent) {
      if (menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open = false;
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, []);

  return <details class="mug-picker" data-group={group.id} ref={menu}
    onFocusOut={event => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) event.currentTarget.open = false;
    }}
    onKeyDown={event => {
      if (event.key === 'Escape' && event.currentTarget.open) {
        event.preventDefault();
        close();
      } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault();
        event.currentTarget.open = true;
        const options = Array.from(event.currentTarget.querySelectorAll('button'));
        const index = options.indexOf(event.target as HTMLButtonElement);
        const next = index < 0 ? Math.max(0, group.choices.findIndex(choice => choice.id === value))
          : (index + (event.key === 'ArrowUp' ? -1 : 1) + options.length) % options.length;
        options[event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 : next]?.focus();
      }
    }}>
    <summary ref={trigger}><span>Покрытие<strong>
      {group.choices.map(choice => <span key={choice.id} aria-hidden={choice.id !== value || undefined}>{choice.label}</span>)}
    </strong></span></summary>
    <div class="mug-picker-options" role="group" aria-label="Варианты покрытия">
      {group.choices.map(choice => <button key={choice.id} type="button" aria-pressed={choice.id === value}
        onClick={() => { onChange(choice.id); close(); }}>{choice.label}</button>)}
    </div>
  </details>;
}
