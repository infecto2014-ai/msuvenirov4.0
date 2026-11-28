import { useEffect, useId, useRef } from 'preact/hooks';
import { COLOR_FREE, COLOR_MIN, GARMENT_COLORS } from '@/data/pricing';
import type { TshirtConfig } from '@/lib/tshirt-order';
import './TshirtColors.css';

type Color = TshirtConfig['color'];

const basic = GARMENT_COLORS.filter(color => COLOR_FREE.includes(color.id));
const palette = GARMENT_COLORS.filter(color => !COLOR_FREE.includes(color.id));
const minimum = COLOR_MIN.tshirt;

function ColorDot({ swatch }: { swatch?: string }) {
  return <span class="tshirt-colors-dot" style={{ backgroundColor: swatch }} aria-hidden="true" />;
}

export default function TshirtColors({ color, qty, qtyRaised, onSelect }: {
  color: Color;
  qty: number;
  qtyRaised: boolean;
  onSelect: (color: Color) => void;
}) {
  const panelId = useId();
  const labelId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const selected = palette.find(option => option.id === color);

  function placePalette() {
    const popup = panel.current;
    const button = trigger.current;
    if (!popup || !button || !popup.matches(':popover-open')) return;

    const anchor = button.getBoundingClientRect();
    const viewport = window.visualViewport;
    const gap = 8;
    const viewLeft = viewport?.offsetLeft ?? 0;
    const viewTop = viewport?.offsetTop ?? 0;
    const viewWidth = viewport?.width ?? document.documentElement.clientWidth;
    const viewHeight = viewport?.height ?? document.documentElement.clientHeight;
    const viewBottom = viewTop + viewHeight - gap;
    const width = Math.min(anchor.width, viewWidth - 2 * gap);
    const left = Math.max(viewLeft + gap, Math.min(anchor.left, viewLeft + viewWidth - width - gap));
    let topEdge = viewTop + gap;
    const preview = button.closest('.tc-grid')?.querySelector('.tc-preview');
    if (preview) {
      const style = getComputedStyle(preview);
      const rect = preview.getBoundingClientRect();
      if (style.position === 'sticky' && rect.top <= parseFloat(style.top) + 1 &&
          rect.right > left && rect.left < left + width && rect.top < viewBottom) {
        topEdge = Math.max(topEdge, rect.bottom + gap);
      }
    }
    if (anchor.bottom <= topEdge || anchor.top >= viewBottom) {
      popup.hidePopover();
      return;
    }

    popup.style.width = `${width}px`;
    const above = Math.max(0, anchor.top - gap - topEdge);
    const below = Math.max(0, viewBottom - anchor.bottom - gap);
    const opensUp = below < popup.scrollHeight && above > below;
    const room = opensUp ? above : below;
    popup.style.maxHeight = `${room}px`;
    popup.style.left = `${left}px`;
    popup.style.top = `${opensUp ? anchor.top - gap - popup.offsetHeight : anchor.bottom + gap}px`;
    popup.dataset.placed = '';
  }

  useEffect(() => {
    const viewport = window.visualViewport;
    window.addEventListener('resize', placePalette);
    window.addEventListener('scroll', placePalette, { passive: true });
    viewport?.addEventListener('resize', placePalette);
    viewport?.addEventListener('scroll', placePalette);
    return () => {
      window.removeEventListener('resize', placePalette);
      window.removeEventListener('scroll', placePalette);
      viewport?.removeEventListener('resize', placePalette);
      viewport?.removeEventListener('scroll', placePalette);
    };
  }, []);

  return <fieldset class="tc-field tc-palette">
    <legend>Цвет футболки</legend>
    <div class="tshirt-colors-basic">
      {basic.map(option => <button key={option.id} type="button" class="tshirt-colors-option"
        aria-pressed={color === option.id} onClick={() => onSelect(option.id)}>
        <ColorDot swatch={option.swatch} />{option.label}
      </button>)}
      <span class="tshirt-colors-basic-min">От 1 шт.</span>
    </div>
    <button ref={trigger} type="button" class="tshirt-colors-trigger" popovertarget={panelId}>
      <span>
        <strong id={labelId}>Цветные футболки</strong>
        {selected && <span class="tshirt-colors-selected"><ColorDot swatch={selected.swatch} />{selected.label}</span>}
      </span>
      <span class="tshirt-colors-trigger-end">
        <span class="tshirt-colors-min">От {minimum} шт.</span>
        <span class="tshirt-colors-chevron" aria-hidden="true" />
      </span>
    </button>
    <div ref={panel} id={panelId} class="tshirt-colors-panel" popover="auto" role="group"
      aria-labelledby={labelId} onBeforeToggle={event => { delete event.currentTarget.dataset.placed; }} onToggle={placePalette}>
      {qty < minimum && <p>При выборе цвета увеличим тираж до {minimum} шт.</p>}
      <div class="tshirt-colors-options">
        {palette.map((option, index) => <button key={option.id} type="button" class="tshirt-colors-option"
          autoFocus={selected ? color === option.id : index === 0}
          aria-pressed={color === option.id} onClick={() => {
            onSelect(option.id);
            panel.current?.hidePopover();
            trigger.current?.focus({ preventScroll: true });
          }}>
          <ColorDot swatch={option.swatch} />{option.label}
        </button>)}
      </div>
    </div>
    <p class="tshirt-colors-adjustment" role="status">
      {qtyRaised && `Тираж увеличен до ${minimum} шт. для цветной футболки.`}
    </p>
  </fieldset>;
}
