import { useEffect, useRef } from 'preact/hooks';
import type { Choice } from '@/data/pricing';
import './CalcPicker.css';

interface Props {
  label: string;
  choices: Choice[];
  value: string | string[];
  groupId: string;
  id?: string;
  describedBy?: string;
  compact?: boolean;
  onChange: (value: string) => void;
}

export default function CalcPicker({ label, choices, value, groupId, id, describedBy, compact, onChange }: Props) {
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

  return <details class="calc-picker" data-group={groupId} data-compact={compact || undefined} ref={menu}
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
        const next = index < 0 ? Math.max(0, choices.findIndex(choice => choice.id === value))
          : (index + (event.key === 'ArrowUp' ? -1 : 1) + options.length) % options.length;
        const option = options[event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 : next];
        if (option) {
          option.focus({ preventScroll: true });
          const list = option.parentElement!;
          const bounds = list.getBoundingClientRect();
          const item = option.getBoundingClientRect();
          if (item.top < bounds.top) list.scrollTop += item.top - bounds.top;
          if (item.bottom > bounds.bottom) list.scrollTop += item.bottom - bounds.bottom;
        }
      }
    }}>
    <summary ref={trigger} id={id} aria-describedby={describedBy}><span><span class="calc-picker-label">{label}</span><strong>
      {choices.map(choice => <span key={choice.id} aria-hidden={choice.id !== value || undefined}>{choice.swatch && <i class="calc-picker-swatch" style={{ backgroundColor: choice.swatch }} />}{choice.label}</span>)}
    </strong></span></summary>
    <div class="calc-picker-options" role="group" aria-label={label}>
      {choices.map(choice => <button key={choice.id} type="button" value={choice.id} aria-pressed={choice.id === value}
        onClick={() => { onChange(choice.id); close(); }}>{choice.swatch && <i class="calc-picker-swatch" style={{ backgroundColor: choice.swatch }} />}{choice.label}</button>)}
    </div>
  </details>;
}
