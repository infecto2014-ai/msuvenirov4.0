import { editorAsset } from '../asset-url.js';

// Слева один раздел за раз: инструменты, библиотека или настройки выделения.
// На телефоне инструменты и настройки открываются снизу.

import { h, uid, isDarkColor } from '../core/util.js';
import { icon } from './icons.js';
import { createStore, createDoc } from '../core/store.js';
import { saveProject, loadProject, rememberLast, lastProjectId, projectFromFile, projectSnapshot } from '../core/storage.js';
import { createCanvas, productColor } from '../editor/canvas.js';
import { attachInteraction } from '../editor/interaction.js';
import { createActions } from '../editor/actions.js';
import { createPanels, PANELS, renderProductColors, productThumb } from './panels.js';
import { createProps } from './props.js';
import { loadProduct, products } from '../products/index.js';
import { ACCEPT } from '../elements/image.js';
import { weight as collageWeight } from '../elements/collage-type.js';
import { photoFonts } from '../elements/photo-template.js';
import { ensureFont } from '../fonts/fonts.js';
import { usedAreas } from '../export/export.js';
import { minimumQuantity, quoteEstimate, rub } from '../order/order.js';

export async function createApp(root, options = {}) {
  root.classList.add('kz');
  const store = createStore();
  const S = store.state;

  // ---------- каркас: сцена на весь экран, панели плавают поверх ----------
  const toast = h('div', { class: 'kz-toast', role: 'status', 'aria-live': 'polite' });
  let toastT;
  const notify = (text, kind = 'info') => {
    toast.textContent = text;
    toast.className = `kz-toast is-on is-${kind}`;
    clearTimeout(toastT);
    toastT = setTimeout(() => toast.classList.remove('is-on'), kind === 'error' ? 6000 : 3500);
  };

  const file = h('input', { type: 'file', accept: ACCEPT, multiple: true, hidden: true });
  const projFile = h('input', { type: 'file', accept: '.json,application/json', hidden: true });

  const sideTabs = h('div', { class: 'kz-sides', role: 'group', 'aria-label': 'Сторона изделия' });
  const productChip = h('button', { class: 'kz-prodchip', disabled: true, onclick: () => openPanel('catalog') });
  const undoB = h('button', { class: 'kz-ib', title: 'Отменить (Ctrl+Z)', 'aria-label': 'Отменить', html: icon('undo'), onclick: () => store.undo() });
  const redoB = h('button', { class: 'kz-ib', title: 'Повторить (Ctrl+Shift+Z)', 'aria-label': 'Повторить', html: icon('redo'), onclick: () => store.redo() });
  const previewB = h('button', { class: 'kz-ib', title: 'Просмотр без рамок', 'aria-label': 'Просмотр без рамок', 'aria-pressed': 'false', html: icon('eye'), onclick: () => setPreview(!root.classList.contains('is-preview')) });
  const saved = h('span', { class: 'kz-saved', role: 'status', 'aria-live': 'polite' });
  const previewLabel = h('span', null, 'Просмотр');
  previewB.classList.add('kz-preview');
  previewB.append(previewLabel);
  const orderTotal = h('span', { class: 'kz-order-total', role: 'status' }, 'Добавьте нанесение');
  const doneB = h('button', { class: 'kz-btn kz-btn-primary kz-done', type: 'button', disabled: true, 'aria-haspopup': 'dialog', onclick: () => openFinish() }, 'В корзину');
  const checkout = h('div', { class: 'kz-checkout' }, orderTotal, doneB);

  const top = options.navigation || h('header', null, h('img', { class: 'kz-logo', src: editorAsset('../styles/logo.svg'), alt: 'Мастерская сувениров' }));
  top.classList.add('kz-top');
  if (options.returnUrl) top.prepend(h('a', { href: options.returnUrl, class: 'kz-back', 'aria-label': 'Вернуться на сайт', title: 'Вернуться на сайт', html: icon('back', 20) }));
  const brand = h('span', { class: 'kz-brand' }, h('span', { html: icon('layers', 22) }), 'Конструктор');
  const historyTools = h('div', { class: 'kz-history' }, undoB, redoB, previewB);
  const orderLink = top.querySelector('[data-order]');
  top.insertBefore(brand, top.querySelector('.print-context') || orderLink);
  top.insertBefore(saved, orderLink);
  top.append(checkout);
  const sidesBar = h('div', { class: 'kz-sidesbar' }, sideTabs);

  const panelId = uid('kz-panel-');
  const tool = (id, title) => {
    const p = PANELS.find(item => item.id === id);
    return h('button', { class: 'kz-tool', disabled:true, 'data-panel': id, 'aria-controls': panelId, 'aria-expanded': 'false', onclick: () => togglePanel(id) },
      h('span', { html: icon(p.icon, 24) }),
      title ? h('span', { class: 'kz-wide' }, title) : null,
      h('span', { class: title ? 'kz-short' : '' }, p.title));
  };
  productChip.dataset.panel = 'catalog';
  productChip.setAttribute('aria-controls', panelId);
  const productRow = h('div', { class: 'kz-product-row' }, productChip);
  const colorLabel = h('div', { class: 'kz-color-label' });
  const colorsBar = h('div', { class: 'kz-swatches', role: 'group' });
  const colorButton = h('button', { class: 'kz-product-color', 'data-panel': 'colors', 'aria-controls': panelId,
    'aria-expanded': 'false', onclick: () => openPanel('colors') });
  const tools = h('nav', { class: 'kz-tools', 'aria-label': 'Инструменты' },
    productRow, h('h2', { class: 'kz-title' }, 'Ваш принт'),
    tool('upload', 'Загрузить фото'), tool('text', 'Добавить текст'), tool('templates'), tool('elements'),
    colorLabel, colorsBar, h('div', { class: 'kz-product-actions' }, colorButton, tool('layers')), tool('projects', 'Мои проекты'));
  const toolBtns = [...tools.querySelectorAll('[data-panel]')];
  // В альбомном режиме низкого экрана панель уходит влево, освобождая высоту.
  const bottomDock = matchMedia('(width < 560px), (width < 860px) and (height > 500px)');
  const mobile = () => bottomDock.matches;
  const propsActions = h('div', { class: 'kz-props-actions' });
  function placeHistory() {
    if (mobile() && !root.classList.contains('is-preview')) {
      const row = root.classList.contains('has-selection') ? propsActions : productRow;
      if (historyTools.parentElement !== row) row.prepend(historyTools);
    } else top.insertBefore(historyTools, orderLink || checkout);
  }
  placeHistory();

  const panelTitle = h('h3');
  const compareView = h('button',{class:'kz-chip kz-compare-view',hidden:true,onclick:()=>previewChoice(!previousCamera)});
  const panelBody = h('div', { class: 'kz-panel-body' });
  const panel = h('aside', { id: panelId, class: 'kz-panel', 'aria-label': 'Панель инструмента' },
    h('header', null, panelTitle, compareView, h('button', { class: 'kz-ib', 'aria-label': 'Закрыть панель', html: icon('close', 18), onclick: closePanel })),
    panelBody);

  // нижний остров: области печати, вид кружки, масштаб
  const areaChips = h('div', { class: 'kz-chips' });
  const viewSeg = h('div', { class: 'kz-seg kz-viewseg' });
  const zoomOut = h('button', { class: 'kz-ib', title: 'Уменьшить', 'aria-label': 'Уменьшить', html: icon('minus', 18) });
  const zoomIn = h('button', { class: 'kz-ib', title: 'Увеличить', 'aria-label': 'Увеличить', html: icon('plus', 18) });
  const zoomV = h('button', { class: 'kz-zoomv', title: 'Вписать в экран' }, '100%');
  const focusB = h('button', { class: 'kz-chip kz-focus', title: 'Переключить: область печати крупно / всё изделие' });
  const zoomBox = h('div', { class: 'kz-zoom' }, zoomOut, zoomV, zoomIn);
  const bottom = h('div', { class: 'kz-bottom' }, h('div', { class: 'kz-isle kz-isle-b' }, areaChips, viewSeg, focusB, zoomBox));

  const stageHost = h('div', { class: 'kz-stagehost' });
  const mugHost = h('div', { class: 'kz-mughost', hidden: true });
  const addMenu = h('div', { class: 'kz-add-menu', hidden: true, 'aria-label': 'Добавить на изделие' },
    h('button', { onclick: () => { closeAdd(); file.click(); } }, 'Изображение'),
    h('button', { onclick: () => { closeAdd(); editPhotoPrint({preset:'blank'}); } }, 'Коллаж'),
    h('button', { onclick: async () => { closeAdd(); await actions.addText(); focusProps('text'); } }, 'Текст'),
    h('button', { onclick: () => openPanel('elements') }, 'Элементы'),
    h('button', { onclick: () => { closeAdd(); openPanel('templates'); } }, 'Шаблон'));
  const addButton = h('button', { class: 'kz-btn', 'aria-expanded': 'false', onclick: () => {
    addMenu.hidden = !addMenu.hidden;
    addButton.setAttribute('aria-expanded', String(!addMenu.hidden));
    if (!addMenu.hidden) addMenu.firstChild.focus({ preventScroll: true });
  } }, h('span', { html: icon('plus', 17) }), 'Добавить принт');
  const hint = h('span', { class: 'kz-hint', 'aria-hidden': 'true' },
    h('span', { class: 'kz-wide' }, 'или перетащите файл'), h('span', { class: 'kz-short' }, 'фото, текст или шаблон'),
    h('span', { html: '<svg viewBox="0 0 50 56" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 53Q49 43 23 6L23 22M23 6L40 14"/></svg>' }));
  const empty = h('div', { class: 'kz-empty' }, addButton, hint, addMenu);
  root.addEventListener('pointerdown', e => { if (!empty.contains(e.target)) closeAdd(); });
  function closeAdd() { addMenu.hidden = true; addButton.setAttribute('aria-expanded', 'false'); }

  const propsBody = h('div', { class: 'kz-props-body' });
  const sheetDone = h('button', { class: 'kz-sheet-done', onclick: () => {
    document.activeElement?.blur();
    store.select([]);
    openPanel(null);
    canvas.setFocus(false);
    drawWorkbar();
    previewB.focus({ preventScroll: true });
  } }, 'Готово');
  propsActions.append(sheetDone);
  const props = h('aside', { class: 'kz-props', 'aria-label': 'Настройки' }, propsActions, propsBody);

  // Product modules are lazy. Do not expose editing commands before the first document.
  tools.inert = true;
  empty.hidden = true;
  root.replaceChildren(top, sidesBar, tools, panel, props, stageHost, mugHost, empty, bottom, toast, file, projFile);

  window.visualViewport?.addEventListener('resize', () => {
    root.style.setProperty('--keyboard-height', window.visualViewport.height + 'px');
    root.classList.toggle('is-keyboard',window.visualViewport.height < window.innerHeight - 100);
  });

  // ---------- модули ----------
  const canvas = createCanvas(store, stageHost);
  const actions = createActions(store, notify);
  const app = { root, store, actions, canvas, notify, options, openPanel, openPlacement, editPhotoPrint, pickFile: () => file.click(), pickProjectFile: () => projFile.click(), switchProduct, openProject, runProcessor, focusText: null };
  attachInteraction(store, canvas, { onRemeasure: (ids) => actions.remeasure(ids) });
  const panels = createPanels(app);
  createProps(app, propsBody);

  async function editPhotoPrint(layout, existing) {
    const doc = S.doc;
    try {
      if (layout?.preset || existing?.layout === 'collage') {
        const { openCollage } = await import('./collage-editor.js');
        if (S.doc !== doc || !root.isConnected || root.querySelector('dialog[open]')) return;
        const wasMug = S.ui.view === 'mug';
        if (wasMug) setView('edit');
        const restoreView = () => { if (wasMug && S.doc === doc) setView('mug'); };
        try {
          return await openCollage(app, layout.preset || existing.composition.preset, existing, layout.files, restoreView);
        } catch (err) { restoreView(); throw err; }
      }
      const { openPhotoTemplate } = await import('./photo-template.js');
      if (S.doc === doc && root.isConnected) openPhotoTemplate(app, layout, existing);
    } catch {
      notify('Не удалось открыть настройки фотопринта. Попробуйте ещё раз.', 'error');
    }
  }

  /** Сообщить сцене, какие края заняты панелями — изделие центрируется в свободной части */
  function updateInsets() {
    const R = root.getBoundingClientRect();
    const rect = (el) => (el.offsetParent && getComputedStyle(el).visibility !== 'hidden' ? el.getBoundingClientRect() : null);
    const t = rect(sidesBar) || rect(top), b = rect(bottom), d = rect(tools), p = S.ui.panel ? rect(panel) : null, pr = rect(props);
    const dock = p || pr || d;
    const low = Math.min(b?.top ?? R.bottom, mobile() && dock ? dock.top : R.bottom);
    const left = !mobile() && dock ? dock.right - R.left : 0;
    canvas.setInsets({ top: t ? t.bottom - R.top : 0, bottom: R.bottom - low, left, right: 0 });
    if (!empty.hidden && S.product) {
      const a = store.area(), m = canvas.areaNode(a.id)?.getScreenCTM();
      if (m) {
        const c = new DOMPoint(a.w / 2, a.h / 2).matrixTransform(m);
        // При увеличении или перемещении не даём кнопке уйти под инструменты.
        const half = empty.offsetWidth / 2 + 5;
        empty.style.left = Math.max(left + half, Math.min(R.width - half, c.x - R.left)) + 'px';
        empty.style.top = Math.max(t.bottom + 24, Math.min(low - 24, c.y)) - R.top + 'px';
      }
    }
  }
  let insetFrame = 0, settleTimer;
  function scheduleInsets() {
    if (!insetFrame) insetFrame = requestAnimationFrame(() => { insetFrame = 0; updateInsets(); });
  }
  const observer = new ResizeObserver(scheduleInsets);
  [root, top, sidesBar, tools, props, panel, bottom].forEach((node) => observer.observe(node));
  const settle = () => {
    scheduleInsets();
    clearTimeout(settleTimer);
    settleTimer = setTimeout(scheduleInsets, 220);
  };

  // ---------- панели ----------
  let pickerTarget, previousCamera;
  function previewChoice(closeUp) {
    if (closeUp && pickerTarget) {
      previousCamera ||= canvas.camera();
      canvas.previewElement(pickerTarget);
    } else if (previousCamera) {
      canvas.previewElement(null);
      canvas.restoreCamera(previousCamera);
      previousCamera = null;
    }
    compareView.textContent = previousCamera ? 'Всё изделие' : 'Крупнее';
  }
  function openPanel(id, opts = {}) {
    actions.cancelLibraryChoice();
    previewChoice(false);
    closeAdd();
    if (mobile()) placeHistory();
    S.ui.panel = id;
    const selection = store.selected();
    pickerTarget = (id==='text' || id==='upload' || opts.replace) && selection.length===1 ? selection[0] : null;
    compareView.hidden = !(pickerTarget && ((id==='text' && pickerTarget.type==='text') ||
      (id==='upload' && pickerTarget.type==='image')));
    if (!compareView.hidden && mobile()) previewChoice(true);
    root.dataset.panel = id || '';
    toolBtns.forEach((b) => {
      const active = b.dataset.panel === id;
      b.classList.toggle('is-on', active);
      b.setAttribute('aria-expanded', String(active));
    });
    if (id) {
      panelTitle.textContent = (id === 'colors' && S.product.colorLabel) || PANELS.find(p => p.id === id).title;
    }
    panels.render(id, panelBody, opts);
    if (id) {
      panelBody.scrollTop = 0;
      panel.querySelector('header .kz-ib').focus({ preventScroll: true });
    }
    settle();
  }
  function closePanel() {
    const trigger = toolBtns.find(b => b.dataset.panel === S.ui.panel);
    openPanel(null);
    (S.ui.selection.length ? sheetDone : trigger)?.focus({ preventScroll: true });
  }
  function togglePanel(id) {
    openPanel(S.ui.panel === id ? null : id);
  }

  function setPreview(on) {
    root.classList.toggle('is-preview', on);
    placeHistory();
    previewLabel.textContent = on ? 'К макету' : 'Просмотр';
    previewB.classList.toggle('is-on', on);
    previewB.setAttribute('aria-pressed', String(on));
    previewB.focus({ preventScroll: true });
    if (on) {
      editPlace = { side: S.ui.side, area: S.ui.area, selection: [...S.ui.selection], view: S.ui.view, panel: S.ui.panel, camera: canvas.camera() };
      openPanel(null);
      const side = usedSides().find((s) => s.id === S.ui.side) || usedSides()[0] || store.side();
      setSide(side.id);
      if (S.product.preview?.type === 'mug') setView('mug');
      canvas.setFocus(false);
    } else if (editPlace) {
      const prev = editPlace;
      editPlace = null;
      store.setUI({ side: prev.side, area: prev.area, view: prev.view, crop: null }, 'side');
      store.select(prev.selection);
      canvas.restoreCamera(prev.camera);
      openPanel(prev.panel);
    }
    previewB.setAttribute('aria-label', on ? 'Вернуться к редактированию' : 'Просмотр без рамок');
    previewB.title = previewB.getAttribute('aria-label');
    drawTop();
    drawWorkbar();
    settle();
  }

  // ---------- верхняя и нижняя панели ----------
  let editPlace = null, sleevesOpen = false, drawnColor, topKey = '';
  bottomDock.addEventListener('change', () => {
    placeHistory();
    if (S.product) { sleevesOpen = false; drawTop(); settle(); }
  });
  function usedSides() {
    return S.product.sides.filter((s) => s.areas.some((a) => S.doc.backgrounds[s.id + ':' + a.id] || store.areaElements(s.id, a.id).some((e) => !e.hidden)));
  }
  function openPlacement(side, area, ids) {
    if (S.ui.view === 'mug') setView('edit');
    if (S.ui.side !== side) setSide(side);
    store.setUI({ area, view: 'edit' }, 'area');
    store.select(ids);
    openPanel(null);
    canvas.setFocus(true);
    drawWorkbar();
    settle();
  }
  function drawTop() {
    const p = S.product;
    if (productChip.dataset.product !== p.id || drawnColor !== S.doc.color) {
      productChip.dataset.product = p.id;
      productChip.title = 'Сменить изделие · ' + p.title;
      productChip.setAttribute('aria-label', productChip.title);
      productChip.replaceChildren(
        h('span', { class: 'kz-product-image', html: productThumb(p, S.doc.color) }),
        h('span', { class: 'kz-product-caption' },
          h('strong', null, p.title),
          h('span', { class: 'kz-product-change' }, 'Сменить', h('span', { class: 'kz-wide' }, ' изделие'), h('span', { html: icon('chevronRight', 15) }))));
      const current = panelBody.querySelector('.kz-card.is-on .kz-card-img');
      if (current) current.innerHTML = productThumb(p, S.doc.color);
    }
    const preview = root.classList.contains('is-preview');
    const used = preview ? usedSides() : [];
    const sides = used.length ? used : p.sides;
    const nextKey = [p.id, preview, mobile(), sleevesOpen, ...sides.map((side) => side.id)].join('|');
    if (nextKey === topKey) {
      for (const b of sideTabs.querySelectorAll('[data-side]')) {
        const active = b.dataset.side === S.ui.side;
        b.classList.toggle('is-on', active);
        if ((b.getAttribute('aria-pressed') === 'true') !== active) b.setAttribute('aria-pressed', String(active));
      }
      return;
    }
    topKey = nextKey;
    const previousFocus = sideTabs.contains(document.activeElement) ? document.activeElement.textContent : '';
    const tabs = [];
    const sleeves = sides.filter((s) => ['left', 'right'].includes(s.id));
    for (const side of sides) {
      if (!preview && mobile() && sleeves.includes(side)) {
        if (side !== sleeves[0]) continue;
        tabs.push(h('button', { class: 'kz-side', 'aria-expanded': String(sleevesOpen), onclick: () => { sleevesOpen = !sleevesOpen; drawTop(); } }, 'Рукава', h('span', { html: icon('chevronDown', 14) })));
        continue;
      }
      tabs.push(sideButton(side));
    }
    sideTabs.replaceChildren(...tabs);
    if (mobile() && sleevesOpen && !preview && sleeves.length) sideTabs.append(h('div', { class: 'kz-sleeves' }, sleeves.map(sideButton)));
    sideTabs.parentElement.hidden = sides.length < 2;
    if (previousFocus) ([...sideTabs.querySelectorAll('button')].find((b) => b.textContent === previousFocus) || sideTabs.querySelector('[aria-expanded]'))?.focus({ preventScroll: true });
    function sideButton(s) {
      return h('button', { 'data-side': s.id, class: 'kz-side' + (s.id === S.ui.side ? ' is-on' : ''), 'aria-pressed': String(s.id === S.ui.side), onclick: () => { sleevesOpen = false; setSide(s.id); } }, s.title);
    }
  }

  function drawColors() {
    const p = S.product;
    drawnColor = S.doc.color;
    colorButton.hidden = colorLabel.hidden = colorsBar.hidden = !p.colors;
    if (!p.colors) { root.dataset.tone = 'light'; return; }
    renderProductColors(colorsBar, p, S.doc.color, actions.setColor);
    const chosen = p.colors.find(color => color.id === S.doc.color);
    colorButton.setAttribute('aria-label', p.colorLabel || 'Цвет изделия');
    colorButton.replaceChildren(h('span', { style: '--sw:' + chosen?.hex }), p.bindings ? 'Пружина' : 'Цвет');
    colorLabel.replaceChildren(p.colorLabel || 'Цвет изделия', h('span', null, chosen?.label || chosen?.name || ''));
    const minimum = p.colorMinimum?.(S.doc.color);
    if (minimum && (S.doc.order?.quantity || 1) < minimum) notify(`Этот цвет доступен от ${minimum} шт.`);
    const palette = panelBody.querySelector('.kz-swatches');
    if (palette) renderProductColors(palette, p, S.doc.color, actions.setColor);
    // фон студии подстраивается под изделие, чтобы и белое, и чёрное смотрелось контрастно
    root.dataset.tone = isDarkColor(productColor(p, S.doc)) ? 'dark' : 'light';
  }

  function setSide(id) {
    const s = S.product.sides.find((x) => x.id === id);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches && S.ui.side !== id) stageHost.animate([{ opacity: .55 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
    store.setUI({ side: id, area: s.areas[0].id, selection: [], crop: null, view: 'edit' }, 'side');
  }

  function drawWorkbar() {
    const side = store.side();
    closeAdd();
    areaChips.replaceChildren(...(side.areas.length > 1 ? side.areas.map((a) =>
      h('button', { class: 'kz-chip' + (a.id === S.ui.area ? ' is-on' : ''), onclick: () => store.setUI({ area: a.id, selection: [] }, 'area') }, a.title)) : []));
    const pv = S.product.preview;
    if (pv?.type === 'mug') {
      const mk = (v, ico, t) => h('button', { class: 'kz-seg-b' + (S.ui.view === v ? ' is-on' : ''), html: icon(ico, 18) + `<span>${t}</span>`, onclick: () => setView(v) });
      const segs = [mk('edit', 'flat', 'Развёртка'), mk('mug', 'mug', 'На кружке')];
      if (S.ui.view === 'mug') {
        segs.push(h('button', { class: 'kz-seg-b', title: 'Повернуть кружку', html: icon('rotateView', 18) + `<span>Ручка ${S.ui.mugView === 'left' ? 'слева' : 'справа'}</span>`, onclick: () => store.setUI({ mugView: S.ui.mugView === 'left' ? 'right' : 'left' }, 'mug') }));
        if (S.product.chameleon) segs.push(h('button', { class: 'kz-seg-b' + (S.ui.mugHot ? ' is-on' : ''), title: 'Кружка-хамелеон: рисунок проявляется от горячего', html: icon('fire', 18) + `<span>${S.ui.mugHot ? 'Горячая' : 'Холодная'}</span>`, onclick: () => store.setUI({ mugHot: !S.ui.mugHot }, 'mug') }));
      }
      viewSeg.replaceChildren(...segs);
      viewSeg.hidden = false;
    } else {
      viewSeg.hidden = true;
    }
    const mugView = S.ui.view === 'mug';
    zoomBox.hidden = focusB.hidden = mugView;
    focusB.innerHTML = icon(canvas.getFocus() ? 'product' : 'fit', 16) + `<span>${canvas.getFocus() ? 'Всё изделие' : 'Область крупно'}</span>`;
    drawEmpty();
  }

  function drawEmpty() {
    const wasEmpty = !empty.hidden;
    empty.hidden = S.doc.elements.some((e) => !e.hidden && e.side === S.ui.side && e.area === S.ui.area) || !!S.doc.backgrounds[S.ui.side + ':' + S.ui.area] || S.ui.view === 'mug';
    root.classList.toggle('has-print', S.doc.elements.some(e => !e.hidden) || Object.values(S.doc.backgrounds).some(Boolean));
    if (wasEmpty !== !empty.hidden) { closeAdd(); settle(); }
  }

  function setView(v) {
    store.setUI({ view: v, selection: v === 'mug' ? [] : S.ui.selection, crop: null }, 'mug');
  }

  let mugToken = 0;
  async function drawMug() {
    const on = S.ui.view === 'mug';
    stageHost.hidden = on;
    mugHost.hidden = !on;
    if (!on) { ++mugToken; return; }
    const t = ++mugToken;
    const { renderMug } = await import('../editor/mug.js');
    const c = await renderMug(S.doc, S.product, { view: S.ui.mugView || 'right', hot: S.ui.mugHot });
    if (t !== mugToken) return;
    c.className = 'kz-mugcanvas';
    mugHost.replaceChildren(c);
  }

  const showZoom = () => (zoomV.textContent = Math.round(canvas.getZoom() * 100) + '%');
  zoomIn.onclick = () => canvas.setZoom(canvas.getZoom() * 1.25);
  zoomOut.onclick = () => canvas.setZoom(canvas.getZoom() / 1.25);
  zoomV.onclick = () => canvas.fit();
  focusB.onclick = () => {
    canvas.setFocus(!canvas.getFocus());
    drawWorkbar();
  };

  canvas.onChange((what) => {
    if (what !== 'camera') return;
    if (!empty.hidden) scheduleInsets();
    showZoom();
  });

  /** На телефоне раскрыть шторку настроек и сфокусировать поле */
  function focusProps(what) {
    if (mobile()) props.classList.add('is-expanded');
    if (what === 'text') app.focusText?.();
  }

  // ---------- сохранение ----------
  let timer;
  let revision = 0;
  let pendingSave = Promise.resolve();
  let scheduledDoc = null, scheduledRevision = -1, scheduledSide = null;
  const itemId = new URL(location.href).searchParams.get('item');

  function markCurrent(doc) {
    const url = new URL(location.href);
    url.searchParams.set('project', doc.id);
    history.replaceState(history.state, '', url);
    rememberLast(doc.id);
  }

  // Сохраняем снимки по порядку, даже когда миниатюра первого ещё рисуется.
  // Ресурсы истории остаются в живом документе для Undo.
  function flushSave() {
    clearTimeout(timer);
    if (!S.doc) return pendingSave;
    if (S.doc === scheduledDoc && revision === scheduledRevision && S.ui.side === scheduledSide) return pendingSave;
    const untouched = !S.doc.id && !S.doc.elements.length && !Object.keys(S.doc.backgrounds).length && saved.textContent !== 'Сохраняю…';
    if (untouched) return pendingSave;
    S.doc.id ||= uid('p');
    if (itemId) S.doc.draftFor = itemId;
    const current = S.doc;
    const doc = projectSnapshot(current);
    const product = S.product, side = S.ui.side, version = revision;
    scheduledDoc = current;
    scheduledRevision = version;
    scheduledSide = side;
    const save = async () => {
      const { thumbnail } = await import('../export/export.js');
      const thumb = await thumbnail(doc, product, side).catch(() => null);
      await saveProject(doc, thumb);
      if (current === S.doc && revision === version) {
        markCurrent(doc);
        saved.textContent = 'Сохранено';
        saved.title = 'Проект сохранён в этом браузере';
        saved.onclick = null;
        saved.removeAttribute('tabindex');
        saved.setAttribute('role', 'status');
        saved.onkeydown = null;
      }
    };
    pendingSave = pendingSave.catch(() => {}).then(save);
    pendingSave.catch(() => {
      if (current === scheduledDoc && version === scheduledRevision && side === scheduledSide) scheduledDoc = null;
      if (current !== S.doc || revision !== version) return;
      saved.textContent = 'Не сохранено';
      saved.title = 'Не удалось сохранить макет. Не закрывайте вкладку и повторите попытку.';
      saved.setAttribute('role', 'status');
      saved.removeAttribute('tabindex');
      saved.onkeydown = null;
      saved.onclick = null;
      notify('Не удалось сохранить макет в браузере. Не закрывайте вкладку и повторите попытку.', 'error');
    });
    return pendingSave;
  }

  function autosave() {
    revision++;
    clearTimeout(timer);
    timer = setTimeout(flushSave, 450);
  }
  app.saveCurrent = flushSave;

  async function switchProduct(id) {
    if (S.product?.id === id) return closePanel();
    const picker = panelBody.querySelector('.kz-catalog');
    if (!picker || picker.hasAttribute('aria-busy')) return;
    picker.setAttribute('aria-busy', 'true');
    let p;
    try {
      p = await loadProduct(id).catch(() => null);
      if (!picker.isConnected) return;
      if (!p) return notify('Не удалось загрузить изделие. Попробуйте ещё раз.', 'error');
      await flushSave();
    } catch {
      return; // flushSave уже показывает ошибку сохранения.
    } finally {
      picker.removeAttribute('aria-busy');
    }
    if (!picker.isConnected) return;
    const url = new URL(location.href);
    url.searchParams.set('product', id);
    for (const key of ['project','color','quantity','size']) url.searchParams.delete(key);
    history.replaceState(history.state, '', url);
    openPanel(null);
    toast.classList.remove('is-on');
    store.load(p, createDoc(p));
    saved.textContent = '';
    productChip.focus({ preventScroll: true });
  }

  async function openProject(id, given, persisted = !given) {
    try {
      const doc = given || await loadProject(id);
      if (!doc) throw new Error('Проект не найден');
      const p = await loadProduct(doc.productId);
      if (!p) throw new Error('В каталоге нет изделия «' + doc.productId + '»');
      if (S.doc) await flushSave();
      await Promise.all(doc.elements.flatMap(e => {
        if (e.type === 'text') return [ensureFont(e.font, e.text, e.weight)];
        if (e.type !== 'photoPrint') return [];
        if (e.layout === 'collage') {
          return e.composition.blocks.filter(b => b.font).map(b => ensureFont(b.font, b.text, collageWeight(b.font)));
        }
        return photoFonts(e).map(f => ensureFont(f, e.word + e.caption + e.date, f === 'Dela Gothic One' ? 400 : 700));
      }));
      store.load(p, doc);
      if (p.id === 'cap' && (doc.elements.some(e => e.side === 'back') || doc.backgrounds['back:back'])) {
        notify('В этом проекте был принт над застёжкой. Эта зона больше не входит в эскиз и смету.', 'warn');
      }
      if (persisted && doc.id) {
        markCurrent(doc);
        saved.textContent = 'Сохранено';
        saved.title = 'Проект сохранён в этом браузере';
      } else saved.textContent = 'Сохраняю…';
      await actions.remeasure(doc.elements.filter(e => e.type === 'text' && !e.tbox).map(e => e.id));
      openPanel(null);
      return true;
    } catch (err) {
      notify(err.message, 'error');
      return false;
    }
  }

  async function runProcessor(p, id) {
    const e = store.el(id);
    const blob = await (await fetch(S.doc.assets[e.asset].src)).blob();
    notify(p.title + '…');
    try {
      const out = await p.run(blob);
      await actions.replaceImage(id, new File([out], 'processed.png', { type: out.type || 'image/png' }));
      notify('Готово', 'ok');
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  let orderFrame;
  function drawOrderTotal() {
    const { doc, product } = S;
    const used = usedAreas(doc, product);
    const quantity = Math.max(minimumQuantity(doc, product), doc.order?.quantity || 1);
    const quote = quoteEstimate(doc, product, quantity, options.quote, used);
    const label = quote ? `Итого ${rub(quote.total)}` : used.length ? 'Индивидуальный расчёт' : 'Добавьте нанесение';
    if (orderTotal.textContent !== label) orderTotal.textContent = label;
    doneB.disabled = !used.length;
  }

  let openingFinish = false;
  async function openFinish() {
    if (openingFinish || root.querySelector('.kz-modal')) return;
    openingFinish = true;
    try {
      await actions.flushMeasurements();
      toast.classList.remove('is-on');
      const m = await import('./finish.js');
      m.openFinish(app);
    } catch (error) {
      notify(error.message || 'Не удалось открыть параметры заказа.', 'error');
    } finally {
      openingFinish = false;
    }
  }

  // ---------- файлы: выбор, перетаскивание, вставка ----------
  function choosePhotoLayout(count) {
    return new Promise(resolve => {
      const choice = h('dialog', { class: 'kz-photo-choice', 'aria-label': 'Добавление фото' },
        h('h3', null, 'Как разместить фото?'),
        h('p', null, 'Выбрано снимков — ' + count + '. В коллаже их можно поменять местами и настроить каждый кадр.'),
        h('button', { class: 'kz-btn kz-btn-primary', onclick: () => choice.close('collage') }, 'Собрать коллаж'),
        h('button', { class: 'kz-btn kz-btn-ghost', onclick: () => choice.close('single') }, 'Добавить по отдельности'),
        h('button', { class: 'kz-btn kz-btn-ghost', onclick: () => choice.close() }, 'Отмена'));
      choice.onclose = () => { choice.remove(); resolve(choice.returnValue); };
      root.append(choice);
      choice.showModal();
    });
  }
  const addFiles = async (files, at) => {
    if (files.length > 1 && files.length <= 25 && files.every(f => f.type.startsWith('image/'))) {
      const layout = await choosePhotoLayout(files.length);
      if (layout === 'collage') return editPhotoPrint({ preset: 'blank', files });
      if (layout !== 'single') return;
    }
    for (const f of files) {
      if (/\.json$/i.test(f.name)) {
        try {
          const imported = await projectFromFile(f);
          imported.id = uid('p');
          if (await openProject(null, imported)) await flushSave();
        } catch (err) {
          notify(err.message, 'error');
        }
      } else await actions.addImageFile(f, at);
    }
  };
  file.onchange = () => {
    addFiles([...file.files]);
    file.value = '';
  };
  projFile.onchange = () => {
    addFiles([...projFile.files]);
    projFile.value = '';
  };
  root.addEventListener('dragover', (e) => {
    if (![...e.dataTransfer.types].includes('Files')) return;
    e.preventDefault();
    root.classList.add('is-drop');
  });
  root.addEventListener('dragleave', (e) => e.target === root || !root.contains(e.relatedTarget) ? root.classList.remove('is-drop') : null);
  root.addEventListener('drop', (e) => {
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    root.classList.remove('is-drop');
    // область под курсором становится активной
    const areaEl = document.elementsFromPoint(e.clientX, e.clientY).find((n) => n.closest?.('[data-area]'))?.closest('[data-area]');
    if (areaEl) store.setUI({ area: areaEl.dataset.area }, 'area');
    const a = store.area();
    const p = canvas.toArea(S.ui.area, e.clientX, e.clientY);
    const f = a.surface;
    const inside = f ? e.target.closest('.kz-stage') && p.x >= f.x && p.y >= f.y && p.x <= f.x + f.w && p.y <= f.y + f.h
      : areaEl && p.x >= 0 && p.y >= 0 && p.x <= a.w && p.y <= a.h;
    addFiles([...e.dataTransfer.files], inside ? p : null);
  });
  document.addEventListener('paste', (e) => {
    if (!root.isConnected || root.querySelector('dialog[open]') || e.target.closest?.('input, textarea')) return;
    const imgs = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
    if (imgs.length) {
      e.preventDefault();
      addFiles(imgs);
    }
  });

  // ---------- клавиатура ----------
  root.tabIndex = -1;
  document.addEventListener('keydown', (e) => {
    if (!root.isConnected || root.querySelector('.kz-modal,dialog[open]')) return;
    const typing = e.target.closest?.('input, textarea, select, [contenteditable]');
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (mod && (k === 'z' || k === 'я')) {
      if (typing) return;
      e.preventDefault();
      e.shiftKey ? store.redo() : store.undo();
      return;
    }
    if (e.key === 'Escape') {
      if (typing) { e.target.blur(); return; }
      if (root.classList.contains('is-preview')) return setPreview(false);
      if (!addMenu.hidden) { closeAdd(); return addButton.focus(); }
      if (S.ui.trial) return store.setUI({ trial: null }, 'trial');
      if (S.ui.panel) return closePanel();
    }
    if (typing || root.classList.contains('is-preview')) return;
    if (mod && (k === 'y' || k === 'н')) return e.preventDefault(), store.redo();
    if (mod && (k === 'd' || k === 'в')) return e.preventDefault(), actions.duplicate();
    if (mod && (k === 'c' || k === 'с')) return actions.copy();
    if (mod && (k === 'v' || k === 'м')) return actions.paste();
    if (mod && (k === 'a' || k === 'ф')) return e.preventDefault(), actions.selectAll();
    if (mod && (k === 'g' || k === 'п')) return e.preventDefault(), e.shiftKey ? actions.ungroup() : actions.group();
    if (e.key === 'Delete' || e.key === 'Backspace') return S.ui.selection.length && (e.preventDefault(), actions.remove());
    if (e.key === 'Escape') return S.ui.crop ? store.setUI({ crop: null }, 'crop') : store.select([]);
    if (e.key === 'Enter' && S.ui.crop) return store.setUI({ crop: null }, 'crop');
    const step = e.shiftKey ? 10 : 1;
    const arrows = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (arrows[e.key] && sideTabs.contains(e.target)) {
      const buttons = [...sideTabs.querySelectorAll('button')];
      const idx = buttons.indexOf(e.target);
      const delta = ['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : -1;
      buttons[(idx + delta + buttons.length) % buttons.length]?.focus();
      e.preventDefault();
      return;
    }
    if (arrows[e.key] && S.ui.selection.length) {
      e.preventDefault();
      actions.nudge(...arrows[e.key]);
    }
  });
  document.addEventListener('keyup', (e) => e.key.startsWith('Arrow') && store.endGesture());

  // двойной клик: текст → редактирование, картинка → обрезка
  canvas.svg.addEventListener('dblclick', (e) => {
    const n = e.target.closest('.kz-el') || document.elementsFromPoint(e.clientX, e.clientY).map((node) => node.closest('.kz-el')).find(Boolean);
    const el = n && store.el(n.dataset.id);
    if (!el || el.locked) return;
    if (el.type === 'photoPrint') { store.select([el.id]); editPhotoPrint(el.layout, el); }
    if (el.type === 'text') {
      if (mobile()) props.classList.add('is-expanded');
      store.select([el.id]);
      app.focusText?.();
    }
    if (el.type === 'image') { store.select([el.id]); store.setUI({ crop: el.id }, 'crop'); }
  });

  // ---------- реакция на изменения ----------
  store.subscribe((what) => {
    if (!S.product) return;
    if (['load', 'doc', 'color'].includes(what) && orderFrame === undefined) {
      orderFrame = requestAnimationFrame(() => {
        orderFrame = undefined;
        drawOrderTotal();
      });
    }
    if (what==='load') {
      tools.inert = false;
      for (const button of toolBtns) button.disabled = false;
    }
    const colorChanged = drawnColor !== S.doc.color;
    if (what === 'load' || what === 'side' || colorChanged || (what === 'doc' && editPlace)) drawTop();
    if (undoB.disabled === store.canUndo()) undoB.disabled = !store.canUndo();
    if (redoB.disabled === store.canRedo()) redoB.disabled = !store.canRedo();
    if (['load', 'side', 'area', 'mug'].includes(what)) drawWorkbar();
    else if (what === 'doc') drawEmpty();
    if (what === 'load' || colorChanged) drawColors();
    if (what === 'mug' || what === 'load' || what === 'side' || (S.ui.view === 'mug' && (what === 'doc' || what === 'color'))) drawMug();
    if (what === 'doc' || what === 'color') {
      if (saved.textContent !== 'Сохраняю…') saved.textContent = 'Сохраняю…';
      autosave();
    }
    if (S.ui.panel === 'layers' && ['doc', 'selection', 'area', 'side', 'load'].includes(what)) panels.render('layers', panelBody);
    if (what === 'load' && ['catalog', 'colors'].includes(S.ui.panel)) openPanel(null);
    // Undo restores new element objects. A picker tied to the old selection must not act on them.
    if (pickerTarget && (what==='doc' || (what==='selection' && !S.ui.selection.length))
      && store.selected()[0] !== pickerTarget) openPanel(null);
    if (['load','side','area'].includes(what) && ['text','upload','elements'].includes(S.ui.panel)) openPanel(null);
    if (previousCamera && pickerTarget?.type==='text' && what==='doc') canvas.previewElement(pickerTarget);
    if (['load','side','area','selection','mug','doc'].includes(what)) {
      const hasSelection = S.ui.selection.length > 0;
      const changed = root.classList.contains('has-selection') !== hasSelection;
      root.classList.toggle('has-selection', hasSelection);
      if (!S.ui.selection.length) props.classList.remove('is-expanded');
      if (changed && mobile()) placeHistory();
      if (what === 'selection' && hasSelection && ['text', 'elements', 'upload', 'templates'].includes(S.ui.panel)) {
        const addingText = S.ui.panel === 'text';
        openPanel(null);
        if (addingText) app.focusText?.();
        else sheetDone.focus({ preventScroll: true });
      }
      if (what === 'selection' && hasSelection) propsBody.scrollTop = 0;
      if (changed || what !== 'doc') settle();
    }
    if (what === 'load') root.dataset.product = S.product.id;
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && saved.textContent === 'Сохраняю…') flushSave(); });

  // ---------- старт ----------
  const startId = options.product === 'keychain' || products.some((p) => p.id === options.product) ? options.product : null;
  const params = new URLSearchParams(location.search);
  const requested = params.get('project');
  const last = requested || (!startId && !itemId && !options.initialDoc && lastProjectId());
  let restored = false;
  if (last) {
    try {
      const doc = await loadProject(last);
      if (doc && (!itemId || doc.draftFor === itemId)) restored = await openProject(null, doc, true);
      else if (requested && !options.initialDoc) notify('Сохранённый проект не найден в этом браузере', 'error');
    } catch { notify('Не удалось восстановить локальный проект', 'error'); }
  }
  if (!restored && options.initialDoc) {
    const doc = structuredClone(options.initialDoc);
    doc.id = uid('p');
    doc.draftFor = itemId;
    if (options.quantity) doc.order = { ...doc.order, quantity: options.quantity };
    restored = await openProject(null, doc);
    if (restored) await flushSave().catch(() => {});
  }
  if (!restored) {
    const p = await loadProduct(startId || products[0].id);
    const doc = createDoc(p);
    if (p.colors?.some(c => c.id === options.color)) doc.color = options.color;
    if (p.sizes?.includes(options.size)) doc.order.size = options.size;
    const qty = Number(options.quantity);
    if (Number.isSafeInteger(qty) && qty > 0) doc.order.quantity = qty;
    store.load(p, doc);
    if (options.side && p.sides.some(side => side.id === options.side)) setSide(options.side);
  }
  openPanel(params.get('panel') === 'templates' ? 'templates' : null);
  if (restored && S.product.preview?.type === 'mug' && params.get('view') === 'mug') setView('mug');
  return app;
}
