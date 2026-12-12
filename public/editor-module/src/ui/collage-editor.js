import { h, isDarkColor, clamp } from '../core/util.js';
import { thumbnailSources } from '../export/export.js';
import { placementFrame } from '../editor/geometry.js';
import { productColor } from '../editor/canvas.js';
import { ACCEPT } from '../elements/image.js';
import {
  overlaps,
  arrangeBlocks,
  createCollage,
  convertPoster,
  blockBox,
  presets,
} from '../elements/collage-presets.js';
import { buildGrid, editGrid, MAX_CELLS } from '../elements/collage-layout.js';
import { prepareType } from '../elements/collage-type.js';
import { validCollage, validBlock } from '../elements/collage-validation.js';
import { remapSlots, placeFiles, commitDraft } from './collage-draft.js';
import { btn, renderPanel, tabOf } from './collage-panels.js';
import { createScene, origin, fitLayer } from './collage-scene.js';
import { gestures } from './collage-gestures.js';
import { icon } from './icons.js';

export async function openCollage(app, preset, existing, files, restoreView) {
  const { store } = app,
    area = store.area(),
    { doc, product } = store.state;
  const frame = placementFrame(area);
  const ink = isDarkColor(doc.backgrounds[store.side().id + ':' + area.id] || productColor(product, doc))
    ? '#ffffff'
    : '#101010';
  const element =
    preset === 'convert'
      ? convertPoster(existing, area)
      : existing
        ? structuredClone(existing)
        : createCollage(preset, area, ink);
  const s = {
    element,
    assets: { ...doc.assets },
    reserve: [],
    tab: 0,
    index: 0,
    block: -1,
    zoom: 1,
    preview: false,
  };
  if (files) remapSlots(s, buildGrid(files.length));
  const sources = {},
    back = [],
    forward = [];
  let lastField, timer, start, wasTab;
  async function previews() {
    const slots = s.element.slots.filter((v) => v.asset && !sources[v.asset]);
    if (!slots.length) return;
    const reduced = await thumbnailSources(s, [
      { type: 'photoPrint', slots: slots.map((v) => ({ asset: v.asset })) },
    ]);
    for (const [id, asset] of Object.entries(reduced)) source(id, asset);
  }
  function source(id, preview) {
    if (!sources[id]) {
      const asset = preview || s.assets[id];
      const [meta, data] = asset.src.split(',');
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      sources[id] = { ...asset, src: URL.createObjectURL(new Blob([bytes], { type: meta.slice(5, -7) })) };
    }
    return sources[id];
  }
  const pickFile = h('input', {
    type: 'file',
    accept: ACCEPT,
    hidden: true,
    onchange: () => {
      const files = [...pickFile.files];
      pickFile.value = '';
      upload(files, start);
    },
  });
  function pick(i, bulk = false) {
    start = i;
    pickFile.multiple = bulk;
    pickFile.click();
  }
  const stage = h('div', { class: 'cc-stage' });
  const notice = h('div', { class: 'cc-notice', role: 'status', hidden: true });
  const message = (text) => {
    notice.textContent = text;
    notice.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => (notice.hidden = true), 4400);
  };
  const panel = h('div', { class: 'cc-tools' });
  const tool = (name, title, fn) =>
    h('button', { type: 'button', title, 'aria-label': title, html: icon(name, 21), onclick: fn });
  const undo = tool('undo', 'Отменить действие', () => step(back, forward));
  const redo = tool('redo', 'Повторить действие', () => step(forward, back));
  const preview = tool('eye', 'Просмотр на изделии', () => {
    s.preview = !s.preview;
    notice.hidden = true;
    show();
    if (s.preview && s.element.slots.some((v) => !v.asset))
      message('Пустые кадры скрыты. Добавьте фото для полного просмотра.');
  });
  const done = btn('Готово', apply, false, 'cc-done');
  const head = h(
    'div',
    { class: 'cc-head' },
    btn('Отмена', cancel),
    h('strong', null, presets[element.composition.preset][0] || 'Коллаж'),
    undo,
    redo,
    preview,
    done,
  );
  const tabs = h(
    'div',
    { class: 'cc-tabs' },
    ['Фото', 'Сетка', 'Текст', 'Детали'].map((name, i) =>
      btn([h('span', { html: icon(['image', 'templates', 'text', 'shapes'][i], 21) }), name], () => go(i)),
    ),
  );
  const minus = btn('−', () => magnify(-1)),
    plus = btn('+', () => magnify(1));
  plus.setAttribute('aria-label', 'Приблизить макет');
  minus.setAttribute('aria-label', 'Отдалить макет');
  const percent = btn('100%', () => {
    s.zoom = 1;
    paint();
  });
  const zoom = h('div', { class: 'cc-zoom' }, minus, percent, plus);
  const fitButton = btn('Вписать макет', fit, false, 'cc-fit');
  const resume = btn(
    'К редактированию',
    () => {
      s.preview = false;
      show();
    },
    false,
    'cc-view',
  );
  const arrange = btn(
    'Убрать наложение',
    () => {
      const copy = structuredClone(s.element.composition);
      try {
        arrangeBlocks(copy);
        if (overlaps(copy)) return message('Сначала открепите пересекающиеся элементы.');
        change(() => (s.element.composition = copy));
      } catch (err) {
        message(err.message);
      }
    },
    false,
    'cc-fit',
  );
  const workspace = h('div', { class: 'cc-work' }, stage, zoom, fitButton, arrange, resume, notice);
  const dialog = h(
    'dialog',
    { class: 'cc', 'aria-label': 'Редактор коллажа' },
    head,
    h('div', { class: 'cc-body' }, h('div', { class: 'cc-panel' }, tabs, panel), workspace),
    pickFile,
  );
  app.root.append(dialog);
  dialog.showModal();
  const scene = createScene(app, stage, existing);
  const api = {
    s,
    change,
    checkpoint,
    paint,
    show,
    pick,
    go,
    message,
    source,
    fit,
    selectBlock,
    selectCell,
    measure,
    focusText,
  };
  const observer = new ResizeObserver(() => {
    if (s.base && dialog.open) paint();
  });
  observer.observe(stage);
  function close() {
    observer.disconnect();
    clearTimeout(timer);
    dialog.close();
    dialog.remove();
    restoreView?.();
    for (const entry of Object.values(sources)) URL.revokeObjectURL(entry.src);
  }
  function cancel() {
    if (!s.busy && (!back.length || confirm('Закрыть коллаж и отменить изменения?'))) close();
  }
  function snapshot() {
    const { element, reserve, base, index, block, tab } = s;
    return structuredClone({ element, reserve, base, index, block, tab });
  }
  function checkpoint(field) {
    if (field && field === lastField) return;
    lastField = field;
    const before = snapshot(),
      redo = forward.splice(0);
    back.push(before);
    const removed = back.length > 60 ? back.shift() : null;
    return () => {
      if (back.at(-1) !== before) return;
      Object.assign(s, back.pop());
      if (removed) back.unshift(removed);
      forward.push(...redo);
    };
  }
  function step(from, to) {
    if (!from.length || s.busy) return;
    to.push(snapshot());
    Object.assign(s, from.pop(), { mode: null, preview: false });
    lastField = null;
    show();
  }
  function change(action) {
    checkpoint();
    action();
    show();
  }
  function setBusy(busy) {
    s.busy = busy;
    panel.inert = busy;
    head.inert = busy;
    tabs.inert = busy;
  }
  function paint(freeze = false, lines) {
    undo.disabled = !back.length;
    redo.disabled = !forward.length;
    percent.textContent = Math.round(100 * s.zoom) + '%';
    minus.disabled = s.zoom <= 0.5;
    plus.disabled = s.zoom >= 4;
    for (const slot of s.element.slots) if (slot.asset) source(slot.asset);
    scene.paint(s, sources, freeze, lines);
    const e = s.element,
      a = ((e.rotation || 0) * Math.PI) / 180;
    const w = (Math.abs(e.w * Math.cos(a)) + Math.abs(e.h * Math.sin(a))) / 2;
    const h = (Math.abs(e.h * Math.cos(a)) + Math.abs(e.w * Math.sin(a))) / 2;
    // На одежде рекомендуемая зона меньше допустимой поверхности.
    const inside = (f) =>
      e.x >= f.x + w - 0.01 && e.y >= f.y + h - 0.01 && e.x + w <= f.x + f.w + 0.01 && e.y + h <= f.y + f.h + 0.01;
    arrange.hidden = freeze || !overlaps(e.composition);
    fitButton.hidden = !arrange.hidden || inside({ x: 0, y: 0, w: area.w, h: area.h });
    s.outside = !inside(frame);
    // В новом постере автоматические надписи могут вырасти выше воротника.
    // Держим композицию в зоне до первого свободного перемещения.
    if (!existing && !freeze && !fitButton.hidden && e.composition.blocks.every(b => b.anchor !== 'free')) {
      s.base = fitLayer(e, area);
      scene.paint(s, sources);
      fitButton.hidden = true;
      s.outside = false;
    }
  }
  function show(freeze = false) {
    dialog.classList.toggle('viewing', s.preview);
    resume.hidden = !s.preview;
    preview.setAttribute('aria-pressed', String(s.preview));
    preview.title = s.preview ? 'Вернуться к редактированию' : 'Просмотр на изделии';
    for (const [i, t] of [...tabs.children].entries()) t.setAttribute('aria-pressed', String(i === s.tab));
    const focus = panel.contains(document.activeElement) ? document.activeElement : null;
    const label = focus?.textContent;
    const top = wasTab === s.tab ? panel.scrollTop : 0;
    panel.replaceChildren(renderPanel(api));
    panel.scrollTop = top;
    wasTab = s.tab;
    if (focus && !freeze) {
      const match = label && [...panel.querySelectorAll('button')].find((v) => v.textContent === label);
      (match || tabs.children[s.tab]).focus({ preventScroll: true });
    }
    paint(freeze);
  }
  function go(tab) {
    s.mode = null;
    s.tab = tab;
    s.zoom = 1;
    const a = s.element.composition.blocks;
    if (tab >= 2 && (!a[s.block] || tabOf(a[s.block]) !== tab)) s.block = a.findIndex((b) => tabOf(b) === tab);
    wasTab = null;
    show();
  }
  function selectBlock(i, freeze = false) {
    s.block = i;
    s.tab = tabOf(s.element.composition.blocks[i]);
    s.mode = null;
    wasTab = null;
    if (!freeze) show();
  }
  function focusText() {
    panel.querySelector('[data-text]')?.select();
  }
  function selectCell(i) {
    const a = s.element.slots,
      j = s.index,
      mode = s.mode;
    s.mode = null;
    if (mode === 'merge') {
      try {
        const grid = editGrid(s.element.composition.grid, { type: 'merge', i: j, j: i });
        change(() => {
          remapSlots(s, grid);
          s.index = j - Number(i < j);
        });
      } catch (err) {
        message(err.message);
        show();
      }
    } else if (mode === 'swap')
      change(() => {
        [a[i], a[j]] = [a[j], a[i]];
        s.index = i;
      });
    else {
      s.index = i;
      wasTab = null;
      show();
      if (!a[i].asset) pick(i);
    }
  }
  function fit() {
    change(() => {
      s.zoom = 1;
      s.base = fitLayer(s.element, area);
    });
  }
  function magnify(dir) {
    s.zoom = clamp(s.zoom + dir * 0.5, 0.5, 4);
    paint();
  }
  async function measure(b) {
    try {
      await prepareType(b);
      if (dialog.open) paint();
    } catch (err) {
      message(err.message);
    }
  }
  async function upload(files, i) {
    if (!files.length || s.busy) return;
    const a = s.element.slots,
      count = a.filter((v) => v.asset).length + files.length;
    if (files.length > 1 && count > MAX_CELLS) return message('В коллаже до 25 фото. Выберите меньше файлов.');
    const expand = files.length > 1 && count > a.length;
    if (expand && !confirm('Увеличить сетку до ' + count + ' кадров для всех выбранных фото?')) return;
    const rollback = checkpoint();
    if (expand) {
      const reserve = s.reserve;
      s.reserve = [];
      remapSlots(s, buildGrid(count));
      s.reserve = reserve;
      i = a.length;
    }
    setBusy(true);
    message('Загружаем фотографии…');
    try {
      const { added, errors } = await placeFiles(s, files, i);
      if (!added) rollback();
      else {
        if (s.tab !== 1) {
          s.tab = 0;
          wasTab = null;
        }
        s.index = i;
        s.mode = null;
      }
      await previews();
      if (errors.length) message(errors[0]);
      else notice.hidden = true;
    } catch (err) {
      rollback();
      message(err.message);
    } finally {
      setBusy(false);
      show();
    }
  }
  async function apply() {
    if (s.busy) return;
    const e = s.element;
    const missing = e.slots.findIndex((v) => !v.asset);
    if (missing >= 0) {
      s.preview = false;
      s.index = missing;
      go(0);
      return message('Добавьте фото в кадр ' + (missing + 1) + ' или выберите сетку поменьше.');
    }
    setBusy(true);
    try {
      await Promise.all(e.composition.blocks.map(prepareType));
      const bad = e.composition.blocks.findIndex((b) => !validBlock(b));
      if (bad >= 0) {
        s.preview = false;
        selectBlock(bad);
        focusText();
        return message('Проверьте выбранный элемент. Заполните поле или удалите его.');
      }
      paint();
      if (s.outside) {
        if (!confirm('Часть рисунка за границей печати. Вписать коллаж целиком?')) return;
        fit();
        return message('Размер изменён. Проверьте макет и нажмите «Готово».');
      }
      if (
        s.reserve.some((slot) => slot.asset) &&
        !confirm('В запасе остались фотографии. В заказ попадут только размещённые кадры. Продолжить?')
      )
        return;
      const result = commitDraft(s);
      if (!validCollage(result.element, result.assets)) return message('Проверьте параметры сетки и надписей.');
      if (store.state.doc !== doc || !app.actions.savePhotoTemplate(result.element, result.assets, existing?.id))
        return message('Макет изменился. Откройте редактор заново.');
      close();
      app.openPanel(null);
    } catch (err) {
      message(err.message);
    } finally {
      setBusy(false);
    }
  }
  // При экранной клавиатуре оставить видимым активное поле ввода.
  const adapt = () => {
    if (!window.visualViewport || window.visualViewport.scale !== 1) return;
    dialog.style.height = window.visualViewport.height + 'px';
    dialog.style.top = window.visualViewport.offsetTop + 'px';
    if (panel.contains(document.activeElement)) document.activeElement.scrollIntoView({ block: 'nearest' });
  };
  window.visualViewport?.addEventListener('resize', adapt);
  dialog.addEventListener('close', () => window.visualViewport?.removeEventListener('resize', adapt), {
    once: true,
  });
  dialog.oncancel = (ev) => {
    ev.preventDefault();
    cancel();
  };
  dialog.onkeydown = (ev) => {
    ev.stopPropagation();
    if (s.busy || ev.target.closest('input,select,textarea')) return;
    if ((ev.metaKey || ev.ctrlKey) && ev.code === 'KeyZ') {
      ev.preventDefault();
      ev.shiftKey ? step(forward, back) : step(back, forward);
      return;
    }
    const c = s.element.composition,
      b = c.blocks[s.block];
    if (/^Arrow/.test(ev.key) && s.tab >= 2 && !s.preview && b && !b.locked) {
      ev.preventDefault();
      const p = blockBox(b, c.rect),
        k = ev.shiftKey ? 10 : 1;
      change(() =>
        Object.assign(b, {
          anchor: 'free',
          x: clamp(p.cx + k * ((ev.key === 'ArrowRight') - (ev.key === 'ArrowLeft')), -1800, 1800),
          y: clamp(p.cy + k * ((ev.key === 'ArrowDown') - (ev.key === 'ArrowUp')), -1800, 1800),
        }),
      );
    }
  };
  dialog.ondragover = (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
  };
  dialog.ondrop = (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    if (s.preview) return;
    const target = ev.target.closest('[data-cell],[data-add-cell]')?.dataset;
    upload([...ev.dataTransfer.files], +(target?.addCell ?? target?.cell ?? s.index));
  };
  try {
    setBusy(true);
    await Promise.all([...element.composition.blocks.map(prepareType), previews()]);
    s.base = existing ? origin(element) : fitLayer(element, area);
    gestures(stage, scene, api);
    setBusy(false);
    show();
    if (files) await upload(files, 0);
  } catch (err) {
    close();
    throw err;
  }
}
