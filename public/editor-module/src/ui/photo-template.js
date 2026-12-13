import { h, uid, SVGNS, isDarkColor, blobToDataURL } from '../core/util.js';
import { ensureFont } from '../fonts/fonts.js';
import { bindLetterGestures } from './photo-letter-gestures.js';
import { OUTLINE_WIDTHS } from '../elements/photo-lettering.js';
import { printCodeError } from '../elements/print-codes.js';
import { productColor } from '../editor/canvas.js';
import { ACCEPT, prepareImageFile } from '../elements/image.js';
import { createPhotoTemplate, fitPhotoTemplate, photoSlots, photoTemplateMarkup, photoCropViewBox, photoRotation, positionLetterPhoto, LETTER_MIN_ZOOM, photoFonts, availableTypefaces, headingFont, CAPTION_FONTS, PHOTO_MAX_ZOOM, PHOTO_LAYOUTS } from '../elements/photo-template.js';

const emptySlot = () => ({ asset: null, zoom: 1, x: .5, y: .5 });
const field = (title, input) => h('label', { class: 'kz-photo-field' }, h('span', null, title), input);
const option = (value, title) => h('option', { value }, title);
const button = (title, action, primary = false, label) => h('button', {
  type: 'button', class: 'kz-btn ' + (primary ? 'kz-btn-primary' : 'kz-btn-ghost'), onclick: action, 'aria-label': label,
}, title);

export function openPhotoTemplate(app, layout, existing) {
  const { store, actions, root } = app;
  const previous = root.querySelector('.kz-photo-dialog');
  if (previous?.open) { previous.focus(); return; }
  const initialLayout = existing?.layout || (typeof layout === 'string' ? layout : layout.layout);
  const doc = store.state.doc, area = store.area();
  const draft = existing ? structuredClone(existing) : createPhotoTemplate(initialLayout, area, layout.word);
  const letters = draft.layout === 'letters';
  const sideId = existing?.side || store.state.ui?.side;
  const areaId = existing?.area || area.id;
  const baseColor = doc.backgrounds[sideId + ':' + areaId] || productColor(store.state.product, doc);
  if (!existing) {
    draft.ink = isDarkColor(baseColor) ? '#ffffff' : '#101010';
  }
  if (letters && (!existing || !draft.letterColor)) draft.letterColor = draft.ink;
  let selected = 0, loading = false, focusLetter = false;
  const slotBank = [];
  const additions = Object.create(null);
  const previewAssets = new Map();
  // Кадрирование перерисовывает SVG многократно. Короткий Blob URL не копирует мегабайты data URI в каждую строку SVG.
  async function cachePreview(id, asset) {
    if (previewAssets.has(id)) return;
    try {
      const blob = await (await fetch(asset.src)).blob();
      if (dialog.open) previewAssets.set(id, { ...asset, src: URL.createObjectURL(blob) });
    } catch {
      // Исходный ресурс остаётся доступен при запрете fetch(data:) политикой сайта.
    }
  }
  const preferredWidth = draft.w;
  const liveFonts = new Set();
  function fit() {
    fitPhotoTemplate(draft, area, preferredWidth);
  }
  const originalFocus = document.activeElement;
  const getAsset = (id) => additions[id] || doc.assets[id];
  let labels = [];
  function syncSlots() {
    labels = photoSlots(draft.layout, draft.word);
    draft.slots?.forEach((slot, i) => { slotBank[i] = slot; });
    draft.slots = labels.map((_, i) => slotBank[i] ||= emptySlot());
    selected = Math.min(selected, Math.max(0, labels.length - 1));
  }

  const dialog = h('dialog', { class: 'kz-photo-dialog', 'aria-label': 'Настроить фотопринт' });
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Предпросмотр фотопринта');
  const example = h('span', { class: 'kz-photo-example' }, 'Пример · замените фотографии');
  const preview = h('div', { class: 'kz-photo-preview' }, svg, example);
  preview.style.setProperty('--photo-paper', baseColor);
  const status = h('p', { role: 'status', class: 'kz-photo-status', 'aria-live': 'polite' });
  const titleInput = h('input', { type: 'text', autocomplete: 'off', oninput: () => {
    draft.word = titleInput.value;
    fit();
    syncSlots();
    drawSlots();
    redraw();
  } });
  const inkTitle = letters ? 'Цвет обводки' : 'Цвет надписи';
  const ink = h('input', { type: 'color', 'aria-label': inkTitle, oninput: () => { draft.ink = ink.value; redraw(); } });
  const effect = h('select', { 'aria-label': 'Обработка фото', onchange: () => { draft.mono = effect.value === 'mono'; redraw(); } },
    option('color', 'Цветные'), option('mono', 'Чёрно-белые'));
  const inkLabel = field(inkTitle, ink);
  const titleLabel = field('Слово', titleInput);
  const codeKind = h('select', { 'aria-label': 'Код внизу', onchange: () => {
    draft.codeKind = codeKind.value;
    updateCode();
    fit(); redraw();
  } }, option('none', 'Без кода'), option('barcode', 'Штрихкод Code 128'), option('qr', 'QR-код'));
  const codeValue = h('input', { type: 'text', autocomplete: 'off', oninput: () => {
    draft.codeValue = codeValue.value;
    updateCode(); redraw();
  } });
  const codeField = field('Текст для кода', codeValue);
  const codeError = h('small', { class: 'kz-code-error', 'aria-live': 'polite' });
  codeError.id = uid('code-error');
  codeValue.setAttribute('aria-describedby', codeError.id);
  codeField.append(codeError);
  function updateCode() {
    const qr = draft.codeKind === 'qr';
    const label = qr ? 'Ссылка или текст для QR' : 'Данные штрихкода';
    codeField.firstElementChild.textContent = label;
    codeValue.setAttribute('aria-label', label);
    codeField.hidden = !draft.codeKind || draft.codeKind === 'none';
    codeValue.placeholder = qr ? 'Ссылка на песню или ваше послание' : 'Например, LOVE-2026';
    const error = printCodeError(draft.codeKind || 'none', codeValue.value);
    codeError.textContent = error;
    codeValue.setAttribute('aria-invalid', String(Boolean(error)));
  }
  codeKind.value = draft.codeKind || 'none';
  codeValue.value = draft.codeValue || '';
  updateCode();
  const textFields = h('div', { class: 'kz-photo-grid' }, titleLabel);
  const effectField = field('Обработка фото', effect);
  let captionFontLabel;
  if (letters) {
    const widths = ['Без обводки', 'Тонкая', 'Средняя', 'Толстая'];
    const outline = h('select', { 'aria-label': 'Обводка букв', onchange: () => {
      draft.outlineWidth = Number(outline.value);
      fit(); redraw();
    } }, OUTLINE_WIDTHS.map((width, i) => option(width, widths[i])));
    outline.value = draft.outlineWidth ?? 0;
    const colorPicker = h('input', { type: 'color', 'aria-label': 'Цвет букв' });
    colorPicker.value = draft.letterColor || draft.ink;
    const hue = h('input', { type: 'range', min: 0, max: 359, value: 0, step: 1,
      class: 'kz-photo-hue', 'aria-label': 'Оттенок букв' });
    const swatch = document.createElement('canvas').getContext('2d');
    function syncHue() {
      const [r, g, b] = colorPicker.value.slice(1).match(/../g).map(hex => parseInt(hex, 16));
      const max = Math.max(r, g, b), delta = max - Math.min(r, g, b);
      if (delta) {
        const sector = max === r ? (g - b) / delta : max === g ? 2 + (b - r) / delta : 4 + (r - g) / delta;
        hue.value = Math.round((sector * 60 + 360) % 360);
      }
    }
    syncHue();
    colorPicker.oninput = () => { draft.letterColor = colorPicker.value; syncHue(); redraw(); };
    hue.oninput = () => {
      swatch.fillStyle = 'hsl(' + hue.value + ' 100% 50%)';
      colorPicker.value = draft.letterColor = swatch.fillStyle;
      redraw();
    };
    textFields.append(effectField, field('Цвет букв', colorPicker), field('Оттенок букв', hue),
      field('Обводка букв', outline), inkLabel);
  } else {
    const typeface = h('select', { 'aria-label': 'Шрифт заголовка', onchange: () => {
      draft.typeface = typeface.value;
      fit();
      redraw();
    } }, availableTypefaces(draft).map(name => option(name, name)));
    typeface.value = headingFont(draft);
    const caption = h('input', { type: 'text', maxlength: 80, 'aria-label': 'Подпись', oninput: () => { draft.caption = caption.value; fit(); redraw(); } });
    const date = h('input', { type: 'text', maxlength: 24, placeholder: '12.08.2026', 'aria-label': 'Дата', oninput: () => { draft.date = date.value; fit(); redraw(); } });
    const captionFont = h('select', { 'aria-label': 'Шрифт подписи', onchange: () => {
      draft.captionFont = captionFont.value;
      redraw();
    } }, CAPTION_FONTS.map(name => option(name, name)));
    captionFont.value = draft.captionFont || CAPTION_FONTS[0];
    caption.value = draft.caption || '';
    date.value = draft.date || '';
    captionFontLabel = field('Шрифт подписи', captionFont);
    textFields.append(field('Шрифт заголовка', typeface), field('Подпись', caption),
      field('Дата', date), effectField, inkLabel, captionFontLabel);
  }
  if (draft.layout === 'poster') textFields.append(field('Код внизу', codeKind), codeField);

  const files = h('input', { type: 'file', accept: ACCEPT, multiple: true, hidden: true, 'aria-label': 'Загрузить несколько фото' });
  const file = h('input', { type: 'file', accept: ACCEPT, hidden: true, 'aria-label': 'Фото выбранного кадра' });
  const frames = h('div', { class: 'kz-photo-frames', role: 'group', 'aria-label': 'Кадры фотопринта' });
  const summary = h('span', { class: 'kz-photo-count' });
  const current = h('strong', { class: 'kz-photo-current' });
  const bulk = button('Загрузить несколько фото', () => files.click());
  const pick = button('Загрузить фото', () => file.click());
  const repeat = !letters && button('Повторить фото в пустых кадрах', () => {
    const source = getAsset(draft.slots[selected]?.asset) ? draft.slots[selected] : draft.slots.find((s) => getAsset(s.asset));
    if (!source) return;
    for (const slot of draft.slots) if (!getAsset(slot.asset)) slot.asset = source.asset;
    status.textContent = 'Пустые кадры заполнены выбранной фотографией.';
    drawSlots(); redraw();
  });
  const center = { x: .5, y: .5 };
  function activeFrame() {
    const slot = draft.slots[selected], asset = getAsset(slot?.asset);
    const frame = svg.querySelector(`[data-photo-slot="${selected}"]`);
    if (!asset || !frame) return null;
    const box = { w: frame.width.baseVal.value, h: frame.height.baseVal.value };
    return { slot, asset, frame, box };
  }
  function updateFrame(active) {
    const { frame, box, asset, slot } = active;
    frame.setAttribute('viewBox', photoCropViewBox(box, asset, slot));
    if (letters) frame.querySelector('use').setAttribute('transform', photoRotation(asset, slot));
    syncControls();
  }
  const enlarge = button('Обрезать и повернуть', () => {
    focusLetter = !focusLetter;
    redraw();
    if (focusLetter) crop.scrollIntoView({ block: 'nearest' });
  });
  function rotate(active, angle) {
    const { slot, box, asset } = active;
    Object.assign(slot, positionLetterPhoto(box, asset, slot, slot.zoom, center, center, angle));
    updateFrame(active);
  }
  function turn(step) {
    const active = activeFrame();
    if (!active) return;
    const angle = (active.slot.angle ?? 0) + step;
    rotate(active, angle > 180 ? angle - 360 : angle < -180 ? angle + 360 : angle);
  }
  const turns = letters && h('div', { class: 'kz-photo-turns' },
    button('↶ 90°', () => turn(-90), false, 'Повернуть фото влево на 90°'),
    button('↷ 90°', () => turn(90), false, 'Повернуть фото вправо на 90°'),
    button('Сбросить', () => {
      const slot = draft.slots[selected];
      draft.slots[selected] = { ...emptySlot(), asset: slot.asset };
      redraw();
    }, false, 'Сбросить обрезку и поворот фото'));
  const controls = [], sliders = [
    ['zoom', 'Масштаб фото', letters ? LETTER_MIN_ZOOM : 1, PHOTO_MAX_ZOOM, .05], ['x', 'По горизонтали', 0, 1, .01], ['y', 'По вертикали', 0, 1, .01],
  ];
  if (letters) sliders.splice(1, 0, ['angle', 'Поворот фото', -180, 180, 1]);
  for (const [key, title, min, max, step] of sliders) {
    const input = h('input', { type: 'range', min, max, step, 'aria-label': title, oninput: () => {
      const active = activeFrame();
      if (!active) return;
      const { slot, box, asset } = active;
      const value = Number(input.value);
      if (key === 'angle') return rotate(active, value);
      if (letters) {
        Object.assign(slot, positionLetterPhoto(box, asset, slot, key === 'zoom' ? value : slot.zoom, center, center));
        if (key !== 'zoom') slot[key] = value;
      } else slot[key] = value;
      updateFrame(active);
    } });
    const output = h('output');
    controls.push({ key, input, output, row: h('label', { class: 'kz-photo-slider' }, h('span', null, title), input, output) });
  }
  const crop = h('div', { class: 'kz-photo-crop' },
    letters && h('small', null, 'Перетащите фото внутри буквы. Чтобы изменить масштаб, используйте ползунок или два пальца.'),
    turns,
    controls.map(c => c.row));
  if (letters) {
    preview.classList.add('kz-photo-letter-preview');
    bindLetterGestures(preview, index => {
      if (loading) return null;
      selected = index;
      drawSlots();
      return activeFrame()?.slot;
    }, (start, zoom, from, to) => {
      const active = activeFrame();
      if (!active) return;
      Object.assign(active.slot, positionLetterPhoto(active.box, active.asset, start, zoom, from, to));
      updateFrame(active);
    });
  }
  const countHeading = h('div', { class: 'kz-photo-heading' }, h('h3', null, 'Фотографии'), summary);
  const picks = h('div', { class: 'kz-photo-picks' }, pick, letters ? enlarge : repeat);
  const fieldset = h('fieldset', { class: 'kz-photo-fields' }, textFields,
    countHeading, bulk, frames, current, picks, crop, files, file);
  const save = button('Применить', apply, true);
  const cancel = button('Отмена', () => dialog.close());
  const footer = h('footer', { class: 'kz-photo-footer' }, status, cancel, save);
  dialog.append(h('div', { class: 'kz-photo-shell' }, h('header', null, h('h2', { tabindex: '-1' }, PHOTO_LAYOUTS[draft.layout].title + ' · ' + draft.word)),
    h('div', { class: 'kz-photo-content' }, preview, h('div', { class: 'kz-photo-scroll' }, fieldset)), footer));
  dialog.addEventListener('keydown', (event) => { event.stopPropagation(); });
  const viewport = window.visualViewport;
  const sizeToKeyboard = () => {
    if (!viewport) return;
    dialog.style.setProperty('--photo-height', viewport.height + 'px');
    dialog.style.setProperty('--photo-top', viewport.offsetTop + 'px');
  };
  dialog.addEventListener('close', () => {
    viewport?.removeEventListener('resize', sizeToKeyboard);
    viewport?.removeEventListener('scroll', sizeToKeyboard);
    for (const asset of previewAssets.values()) URL.revokeObjectURL(asset.src);
    dialog.remove();
    if (originalFocus?.isConnected) originalFocus.focus({ preventScroll: true });
  });
  dialog.addEventListener('dragover', (e) => { e.stopPropagation(); if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  dialog.addEventListener('drop', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (!loading && e.dataTransfer.files.length) upload([...e.dataTransfer.files], e.dataTransfer.files.length === 1 ? [selected] : bulkIndices());
  });
  dialog.addEventListener('paste', (e) => {
    if (e.clipboardData?.files.length) {
      e.preventDefault(); e.stopPropagation();
      if (!loading) upload([...e.clipboardData.files], [selected]);
    }
  });
  files.onchange = () => {
    const batch = [...files.files];
    files.value = '';
    if (batch.length) upload(batch, bulkIndices());
  };
  file.onchange = () => {
    const chosen = file.files[0];
    file.value = '';
    if (chosen) upload([chosen], [selected]);
  };

  function bulkIndices() {
    const all = draft.slots.map((_, i) => i);
    const missing = all.filter((i) => !getAsset(draft.slots[i].asset));
    return missing.length ? missing : all;
  }
  async function upload(batch, targets) {
    if (loading || !targets.length || !draft.slots.length) return;
    loading = fieldset.disabled = save.disabled = true;
    let added = 0;
    const failures = [];
    for (const image of batch) {
      if (added === targets.length || !dialog.open) break;
      status.textContent = 'Загружаем ' + image.name + '…';
      try {
        const { blob, w, h } = await prepareImageFile(image);
        const asset = { src: await blobToDataURL(blob), w, h, name: image.name };
        if (!dialog.open) return;
        const id = uid('a');
        additions[id] = asset;
        previewAssets.set(id, { ...asset, src: URL.createObjectURL(blob) });
        draft.slots[targets[added++]] = { ...emptySlot(), asset: id };
      } catch (err) {
        failures.push(image.name + ' — ' + (err.message || 'не удалось прочитать файл'));
      }
    }
    loading = fieldset.disabled = save.disabled = false;
    if (!dialog.open) return;
    if (added) selected = targets[0];
    const extra = batch.length - added - failures.length;
    status.textContent = [added && `Загружено фото: ${added}.`, extra > 0 && `Свободные кадры закончились. Осталось файлов: ${extra}.`, ...failures].filter(Boolean).join(' ');
    drawSlots(); redraw();
    if (letters && added) enlarge.scrollIntoView({ block: 'nearest' });
  }
  function selectInitialSlot() {
    syncSlots();
    selected = 0;
  }
  function drawForm() {
    syncSlots();
    const label = letters ? 'Слово' : draft.layout === 'archive' ? 'Отчество' : 'Заголовок';
    titleInput.setAttribute('aria-label', label);
    titleLabel.firstElementChild.textContent = label;
    titleInput.maxLength = letters ? 20 : 40;
    titleInput.value = draft.word || '';
    ink.value = draft.ink || '#101010';
    effect.value = draft.mono ? 'mono' : 'color';
    status.textContent = '';
    drawSlots(); redraw();
  }
  function chooseSlot(i) {
    selected = i;
    drawSlots();
    if (focusLetter) redraw();
    const active = frames.children[i];
    active?.focus({ preventScroll: true });
    active?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function drawSlots() {
    const filled = draft.slots.filter((s) => getAsset(s.asset)).length;
    summary.textContent = `${filled} из ${labels.length}`;
    const scroll = frames.scrollLeft;
    frames.replaceChildren(...labels.map((label, i) => {
      const asset = getAsset(draft.slots[i].asset);
      const addPhoto = letters && !asset;
      return h('button', { type: 'button', class: 'kz-photo-frame', 'data-slot': i,
        'aria-label': addPhoto ? label + ' · Добавить фото' : label, 'aria-pressed': String(selected === i),
        onclick: () => {
          chooseSlot(i);
          if (addPhoto) file.click();
        } },
        asset ? h('img', { src: (previewAssets.get(draft.slots[i].asset) || asset).src, alt: '' }) : h('span', { class: 'kz-photo-plus', 'aria-hidden': 'true' }, '+'), h('small', null, label));
    }));
    frames.scrollLeft = scroll;
    const slot = draft.slots[selected], asset = slot && getAsset(slot.asset);
    current.textContent = slot ? labels[selected] + (asset ? ' · ' + asset.name : '') : 'Введите слово, чтобы добавить фотографии.';
    pick.disabled = bulk.disabled = !labels.length;
    picks.hidden = letters && !asset;
    pick.textContent = letters || asset ? 'Заменить фото' : 'Загрузить фото';
    if (repeat) {
      repeat.hidden = !filled || filled === labels.length;
      const repeatSource = asset || draft.slots.map((s) => getAsset(s.asset)).find(Boolean);
      repeat.title = repeatSource ? 'Заполнить пустые кадры фотографией ' + repeatSource.name : '';
      repeat.textContent = asset ? 'Повторить фото в пустых кадрах' : 'Повторить первое фото в пустых кадрах';
    }
    bulk.title = filled === labels.length ? 'Заменить фотографии по порядку' : 'Заполнить пустые кадры по порядку';
    crop.hidden = !asset;
    syncControls();
    for (const hit of svg.querySelectorAll('[data-letter-slot]')) {
      hit.classList.toggle('is-current', Number(hit.dataset.letterSlot) === selected);
    }
  }
  function syncControls() {
    const active = activeFrame();
    if (!active) return;
    const { slot, box, asset } = active;
    const values = letters && !slot.free ? positionLetterPhoto(box, asset, slot, slot.zoom, center, center) : slot;
    for (const { key, input, output } of controls) {
      const value = values[key] ?? 0;
      input.value = value;
      output.textContent = key === 'angle' ? value + '°' : Math.round(value * 100) + '%';
    }
  }
  function redraw() {
    if (captionFontLabel) captionFontLabel.hidden = !draft.caption && !draft.date;
    inkLabel.hidden = letters && !draft.outlineWidth;
    focusLetter = focusLetter && !crop.hidden;
    preview.classList.toggle('is-cropping', focusLetter);
    enlarge.textContent = focusLetter ? 'Показать всё слово' : 'Обрезать и повернуть';
    if (focusLetter) svg.removeAttribute('viewBox');
    else svg.setAttribute('viewBox', `${-draft.w / 2} ${-draft.h / 2} ${draft.w} ${draft.h}`);
    for (const family of photoFonts(draft)) if (!liveFonts.has(family)) {
      liveFonts.add(family);
      ensureFont(family, 'Я Aa', family === 'Dela Gothic One' ? 400 : 700);
    }
    const missingPhotos = draft.slots.some((slot) => !getAsset(slot.asset));
    example.hidden = focusLetter || !missingPhotos;
    const images = Object.fromEntries(draft.slots.filter((s) => s.asset).map((s) => [s.asset, previewAssets.get(s.asset) || getAsset(s.asset)]));
    svg.innerHTML = photoTemplateMarkup(draft, images, { demo: missingPhotos, editable: true, focusLetter: focusLetter ? selected : undefined });
    svg.querySelector(`[data-letter-slot="${selected}"]`)?.classList.add('is-current');
    syncControls();
  }
  function apply() {
    if (loading) return;
    if (draft.layout === 'letters' && /[^А-Яа-яЁёA-Za-z0-9 -]/u.test(draft.word)) {
      status.textContent = 'Для буквенного принта используйте русский или английский алфавит, цифры, пробелы и дефис.';
      titleInput.focus(); return;
    }
    if (!draft.word?.trim() || !labels.length) {
      status.textContent = draft.layout === 'archive' ? 'Введите отчество.' : 'Введите текст для фотопринта.';
      titleInput.focus(); return;
    }
    const error = printCodeError(draft.codeKind || 'none', draft.codeValue || '');
    if (error) { status.textContent = error; codeValue.focus(); return; }
    const missing = draft.slots.findIndex((slot) => !getAsset(slot.asset));
    if (missing !== -1) {
      status.textContent = letters ? 'Нажмите «+» и добавьте фото в каждую букву.' : draft.slots.some((slot) => getAsset(slot.asset))
        ? 'Добавьте фото в каждый кадр или повторите уже загруженное фото.'
        : 'Загрузите свои фотографии для печати.';
      chooseSlot(missing); return;
    }
    const used = Object.fromEntries(draft.slots.filter((s) => additions[s.asset]).map((s) => [s.asset, additions[s.asset]]));
    try {
      const result = draft.codeKind === 'none' ? { ...draft, codeValue: '' } : draft;
      actions.savePhotoTemplate(result, used, existing?.id);
      dialog.close();
    } catch (err) {
      status.textContent = err.message || 'Не удалось применить фотопринт.';
    }
  }

  selectInitialSlot();
  drawForm();
  root.append(dialog);
  dialog.showModal();
  sizeToKeyboard();
  viewport?.addEventListener('resize', sizeToKeyboard);
  viewport?.addEventListener('scroll', sizeToKeyboard);
  if (existing) {
    const ids = [...new Set(draft.slots.map((s) => s.asset).filter(Boolean))];
    void (async () => {
      for (const id of ids) {
        if (!dialog.open) return;
        if (getAsset(id)) await cachePreview(id, getAsset(id));
      }
      if (dialog.open) { drawSlots(); redraw(); }
    })();
  }
  dialog.querySelector('h2').focus({ preventScroll: true });
  return dialog;
}
