// Подготовка макета к заявке. Печатные PNG передаются только в смету мастерской.
import { h, download } from '../core/util.js';
import { icon } from './icons.js';
import { usedAreas, mockupSVG, rasterize } from '../export/export.js';
import { minimumQuantity, quoteEstimate, rub, estimatePayload, estimateFiles } from '../order/order.js';
import { projectSnapshot, projectToBlob } from '../core/storage.js';
import { orderPreview } from '../order/preview.js';
import { dimensions } from '../editor/geometry.js';

export function openFinish(app) {
  const { store, notify } = app;
  const { doc, product } = store.state;
  const used = usedAreas(doc, product);
  const opener = document.activeElement;
  let working = false;
  const close = () => {
    if (working) return;
    opener?.focus();
    overlay.classList.remove('is-open');
    setTimeout(() => overlay.remove(), 200);
    document.removeEventListener('keydown', onKey);
  };
  const onKey = e => {
    if (e.key === 'Escape') close();
    if (e.key !== 'Tab') return;
    if (working) { e.preventDefault(); sheet.focus(); return; }
    const fields = [...sheet.querySelectorAll('button:not(:disabled),input,select,a[href]')];
    if (e.shiftKey && document.activeElement === fields[0]) { e.preventDefault(); fields.at(-1)?.focus(); }
    if (!e.shiftKey && document.activeElement === fields.at(-1)) { e.preventDefault(); fields[0]?.focus(); }
  };
  document.addEventListener('keydown', onKey);

  const minQty = minimumQuantity(doc, product);
  const form = {
    quantity: Math.max(minQty, doc.order?.quantity || 1),
    size: doc.order?.size || product.sizes?.[2] || null,
  };
  const priceBox = h('div', { class: 'kz-price' });
  const reference = app.options.calculatorReference;
  const status = h('div', { class: 'kz-order-status', role: 'status' });
  const drawPrice = () => {
    const est = quoteEstimate(doc, product, form.quantity, app.options.quote, used);
    priceBox.replaceChildren();
    if (reference?.productId === product.id) {
      const sum = reference.total === null ? 'индивидуальный расчёт' : rub(reference.total);
      priceBox.append(h('p', null, `В калькуляторе · ${reference.formats} · ${reference.quantity} шт. · ${sum}`));
    }
    if (!est) {
      priceBox.append(h('b', null, used.length ? 'Индивидуальный расчёт' : 'Добавьте нанесение для расчёта'),
        used.length ? h('small', null, 'Стоимость этого макета уточнит мастерская.') : '');
      return;
    }
    for (const print of est.printSizes ?? []) {
      priceBox.append(h('p', null, `Для нанесения ${dimensions(print)} наименьший подходящий формат — `,
        h('b', null, print.format), '.'));
    }
    priceBox.append(
      h('ul', null, est.lines.map(l => h('li', null, h('span', null, l.title), h('b', null, rub(l.price))))),
      h('div', { class: 'kz-price-t' }, h('span', null, `По макету, ${est.quantity} шт.`), h('b', null, rub(est.total))),
      h('small', null, 'Цена предварительная. Итоговую стоимость подтвердит менеджер после проверки макета. Она может быть ниже.'));
    if (minQty > 1) priceBox.append(h('small', null, `Минимальный тираж для этого варианта — ${minQty} шт.`));
  };
  const quantity = h('input', { class: 'kz-in', type: 'number', min: minQty, inputmode: 'numeric', value: form.quantity });
  quantity.oninput = () => {
    form.quantity = quantity.valueAsNumber;
    if (!Number.isSafeInteger(form.quantity) || form.quantity < minQty) {
      priceBox.textContent = `Укажите целый тираж от ${minQty} шт.`;
      return;
    }
    store.change(d => { d.order = { ...(d.order || {}), quantity: form.quantity }; }, { history: false });
    drawPrice();
  };
  const catalogue = app.options.garmentLabels?.(product.id);
  const labels = catalogue?.length ? [...catalogue] : product.sizes;
  const run = app.options.sizeRun?.model === product.id ? app.options.sizeRun : null;
  const mixed = run && !labels?.includes(run.label);
  if (mixed) labels.unshift(run.label);
  const size = labels ? h('select', { class: 'kz-select' }, labels.map(value => h('option', { value }, value))) : null;
  if (size) {
    if (run && !doc.order?.sizeConfirmed) form.size = run.label;
    if (form.size === '2XL' && labels.includes('XXL')) form.size = 'XXL';
    if (!labels.includes(form.size)) {
      size.prepend(h('option', { value: '' }, 'Уточнить размер'));
      form.size = '';
    }
    size.value = form.size;
    size.onchange = () => {
      form.size = size.value;
      store.change(d => { d.order = { ...(d.order || {}), size: form.size, sizeConfirmed: true }; }, { history: false });
    };
  }
  const submit = h('button', { class: 'kz-btn kz-btn-primary', type: 'button' }, 'В корзину');
  submit.onclick = async () => {
    if (working) return;
    if (!used.length) { notify('Добавьте рисунок, текст или фон зоны', 'error'); return; }
    if (!Number.isSafeInteger(form.quantity) || form.quantity < minQty) { quantity.focus(); notify('Проверьте тираж', 'error'); return; }
    if (mixed && form.size === run.label && form.quantity !== run.qty) {
      status.textContent = 'Для выбранных размеров нужен тираж ' + run.qty + ' шт. Верните его или выберите один размер для всего тиража.';
      quantity.focus();
      return;
    }
    if (typeof app.options.onEstimate !== 'function') { notify('Не удалось подключить форму. Откройте конструктор на сайте мастерской.', 'error'); return; }
    working = true;
    const fields = sheet.querySelectorAll('input,select,button');
    fields.forEach(el => { el.disabled = true; });
    sheet.setAttribute('aria-busy', 'true');
    sheet.focus();
    submit.textContent = 'Готовим макет…';
    try {
      await app.saveCurrent();
      const snapshot = projectSnapshot(doc);
      for (const id of Object.keys(snapshot.assets)) snapshot.assets[id] = { ...snapshot.assets[id] };
      snapshot.order = { size: form.size, quantity: form.quantity };
      const payload = estimatePayload(snapshot, product, form.quantity);
      payload.files = await estimateFiles(payload, product, title => { status.textContent = 'Подготовка макета · ' + title; });
      status.textContent = 'Готовим превью всех сторон изделия…';
      payload.preview = await orderPreview(snapshot, product);
      await app.options.onEstimate(payload);
      status.textContent = 'Макет добавлен в корзину';
    } catch (error) {
      status.textContent = error.message;
      notify(error.message || 'Не удалось подготовить макет. Попробуйте ещё раз.', 'error');
    } finally {
      working = false;
      fields.forEach(el => { el.disabled = false; });
      submit.textContent = 'В корзину';
      sheet.removeAttribute('aria-busy');
      submit.focus();
    }
  };
  // Показываем только стороны с нанесением. Полный файл для сметы собирается отдельно.
  const views = h('div', { class: 'kz-finish-views' });
  async function showViews() {
    for (const side of new Set(used.map(item => item.side))) {
      if (!views.isConnected || working) return;
      const scale = 440 / Math.max(side.width, side.height);
      const canvas = await rasterize(await mockupSVG(doc, product, side.id), side.width * scale, side.height * scale);
      views.append(h('figure', null, canvas, h('figcaption', null, product.title + ' · ' + side.title)));
    }
  }
  const sheet = h('div', { class: 'kz-finish', role: 'dialog', tabindex: -1, 'aria-modal': 'true', 'aria-label': 'Параметры заказа' },
    h('header', null, h('h3', null, 'Параметры заказа'), h('button', { class: 'kz-ib', 'aria-label': 'Закрыть', html: icon('close', 20), onclick: close })),
    h('div', { class: 'kz-finish-body' }, views,
      h('section', { class: 'kz-sec kz-order' },
        h('p', { class: 'kz-note' }, 'К заявке приложим макет и превью изделия со всех сторон.',
          doc.elements.some(e => !e.hidden && e.type === 'photoPrint' && e.layout === 'letters')
            ? ' Фотографии внутри букв передадим мастеру отдельными файлами в ZIP.' : ''),
        app.options.demo && h('div', { class: 'kz-note' },
          h('p', null, 'Это демонстрационная версия. Для заказа скачайте проект и откройте его на основном сайте через «Проекты» → «Открыть файл проекта».'),
          h('button', { type: 'button', class: 'kz-btn kz-btn-ghost', onclick: () =>
            download(projectToBlob({ ...doc, order: form }), product.id + '.msuv.json') }, 'Скачать проект'),
          h('a', { href: app.options.liveEditor, target: '_blank', rel: 'noopener noreferrer' }, 'Открыть рабочий конструктор ↗')),
        used.some(({ area }) => area.proofOnly) && h('p', { class: 'kz-note' }, 'Для зон с ориентировочными размерами приложим эскиз. Мастер сверит границы нанесения перед печатью.'),
        h('div', { class: 'kz-grid2' },
          size && h('label', { class: 'kz-f' }, h('span', { class: 'kz-f-l' }, 'Размер'), size),
          h('label', { class: 'kz-f' }, h('span', { class: 'kz-f-l' }, 'Количество'), quantity)),
        priceBox, submit, status)));
  const overlay = h('div', { class: 'kz-modal', onclick: e => { if (e.target === overlay) close(); } }, sheet);
  app.root.append(overlay);
  showViews().catch(() => views.replaceChildren(h('p', { class: 'kz-note' }, 'Предпросмотр недоступен. Проверьте макет в редакторе.')));
  drawPrice();
  sheet.querySelector('button').focus();
  requestAnimationFrame(() => overlay.classList.add('is-open'));
}
