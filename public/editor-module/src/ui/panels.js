// Левые панели: изделие, шаблоны, фото, текст, элементы, слои, проекты.

import { h, isDarkColor, uid } from '../core/util.js';
import { findItems, libraryState } from './library-search.js';
import { createLibraryPicker } from './library-picker.js';
import { icon } from './icons.js';
import { categories, products, loadProduct } from '../products/index.js';
import { DEFAULT_TEXT, measureText, textMarkup } from '../elements/text.js';
import { TEXT_STYLES, stylePatch } from '../elements/text-styles.js';
import { shapeIcon } from '../elements/shapes.js';
import { STICKER_ITEMS, stickerURL } from '../elements/stickers.js';
import { FRAMES, framePatch } from '../elements/photo-frames.js';
import { SHAPE_ITEMS } from '../elements/library.js';
import { ACCEPT, imageMarkup } from '../elements/image.js';
import { presets, createCollage, frameOf } from '../elements/collage-presets.js';
import { prepareType } from '../elements/collage-type.js';
import { createPhotoTemplate, photoTemplateMarkup, photoFonts } from '../elements/photo-template.js';
import { contentSig, elementLabel, elementMarkup } from '../elements/index.js';
import { createHolidayPrint, holidayArea, holidayProduct, HOLIDAY_TEMPLATES } from '../elements/holiday-templates.js';
import { listProjects, deleteProject } from '../core/storage.js';
import { FONT_CATS, FONT_ITEMS, ensureFont, fontStack, supportsText } from '../fonts/fonts.js';
import { bounds, dimensions } from '../editor/geometry.js';
import { color, createBinder } from './controls.js';

export const PANELS = [
  { id: 'catalog', title: 'Выбор изделия', icon: 'product' },
  { id: 'colors', title: 'Цвет изделия' },
  { id: 'templates', title: 'Шаблоны', icon: 'templates' },
  { id: 'upload', title: 'Фото', icon: 'image' },
  { id: 'text', title: 'Текст', icon: 'text' },
  { id: 'elements', title: 'Элементы', icon: 'shapes' },
  { id: 'layers', title: 'Слои', icon: 'layers' },
  { id: 'projects', title: 'Проекты', icon: 'folder' },
];

export function renderProductColors(container, product, selected, choose) {
  if (container.dataset.product !== product.id) {
    container.dataset.product = product.id;
    container.setAttribute('aria-label', product.colorLabel || 'Цвет изделия');
    container.replaceChildren(...product.colors.map(color => h('button', {
      type: 'button', class: 'kz-swatch', style: `--sw:${color.hex}`,
      title: color.label || color.name, 'aria-label': color.label || color.name, onclick: () => choose(color.id),
    })));
    if (product.bindings) {
      const position = h('select', { class: 'kz-binding', 'aria-label': 'Положение пружины' },
        product.bindings.map(binding => h('option', { value: binding.id }, binding.name)));
      position.onchange = () => {
        const current = product.colors.find(f => f.id === container.dataset.selected);
        const next = product.colors.find(f => f.wire === current.wire && f.binding === position.value);
        if (next) choose(next.id);
      };
      container.append(position);
    }
  }
  const finish = product.colors.find(color => color.id === selected) || product.colors[0];
  if (product.bindings) {
    container.dataset.selected = finish.id;
    container.querySelector('select').value = finish.binding;
  }
  product.colors.forEach((color, index) => {
    const button = container.children[index];
    const active = color.id === selected;
    button.hidden = Boolean((color.legacy && !active) || (color.binding && color.binding !== finish.binding));
    button.classList.toggle('is-on', active);
    button.setAttribute('aria-pressed', String(active));
  });
}

export function productThumb(p, selected) {
  const side = p.sides[0];
  const colorId = selected || p.defaultColor;
  const color = p.colors?.find(c => c.id === colorId)?.hex || p.colors?.[0]?.hex || '#ffffff';
  const m = p.preview?.type === 'mug' ? p.preview.body({ hot: !p.chameleon }) : side.mockup({ color, colorId, isDark: isDarkColor(color) });
  // В каталоге есть уменьшенные фото базовых вариантов. Остальные уже загружены на холсте.
  let artwork = m.under + m.over;
  if (colorId === p.defaultColor) artwork = artwork.replaceAll('/assets/products/', '/assets/products/catalog/');
  const prefix = uid('thumb') + '-';
  artwork = artwork.replaceAll('id="', 'id="' + prefix).replaceAll('url(#', 'url(#' + prefix);
  return `<svg viewBox="0 0 ${m.width || side.width} ${m.height || side.height}" aria-hidden="true">${artwork}</svg>`;
}

export function createPanels(app) {
  const { store, actions } = app;
  const S = store.state;

  let io, refreshHoliday;
  /** Выполнить fn, когда элемент появится в панели (миниатюры, шрифты) */
  function lazy(el, fn) {
    io ||= new IntersectionObserver((ents) => {
      for (const e of ents) if (e.isIntersecting) {
        io.unobserve(e.target);
        e.target._lazy?.();
      }
    }, { rootMargin: '160px' });
    el._lazy = fn;
    io.observe(el);
  }

  // ---------- Изделие ----------
  function catalog(body) {
    const cur = S.product;
    const items = products.map(p => ({
      ...p, categories: [p.category],
      tags: [p.id, p.subtitle, categories.find(c => c.id === p.category)?.title],
    }));
    const filter = { category: '', query: '' };
    const search = h('input', {
      type: 'search', class: 'kz-in', placeholder: 'Найти изделие', 'aria-label': 'Найти изделие',
      oninput: () => { filter.query = search.value.replace(/a(?=\d)/gi, 'а'); draw(); },
    });
    const short = { stationery: 'Блокноты', ornaments: 'Шары' };
    const groups = h('div', { class: 'kz-lib-groups', role: 'group', 'aria-label': 'Категории изделий' },
      [{ id: '', title: 'Все' }, ...categories].map(c => h('button', {
        type: 'button', value: c.id, onclick: () => { filter.category = c.id; draw(); },
      }, short[c.id] || c.title)));
    const grid = h('div', { class: 'kz-cards' });
    const empty = h('div', { class: 'kz-lib-empty' }, h('p', { role: 'status' }, 'Подходящих изделий нет'),
      h('button', { onclick: () => {
        filter.category = search.value = filter.query = '';
        draw();
        search.focus();
      } }, 'Сбросить фильтры'));
    const controls = h('div', { class: 'kz-catalog-controls' }, search, groups);
    const list = h('div', { class: 'kz-catalog' }, controls);
    if (S.doc.elements.length || Object.values(S.doc.backgrounds).some(Boolean)) {
      list.append(h('p', { class: 'kz-note' }, 'Откроется чистое изделие. Текущий макет останется в «Моих проектах».'));
    }
    list.append(grid, empty);
    body.replaceChildren(list);
    draw();

    function draw() {
      io?.disconnect();
      for (const b of groups.children) b.setAttribute('aria-pressed', String(b.value === filter.category));
      const matches = findItems(items, filter);
      empty.hidden = !!matches.length;
      grid.replaceChildren(...matches.map(p => {
        const active = cur.id === p.id;
        const image = h('span', { class: 'kz-card-img' });
        const card = h('button', {
          type: 'button', class: 'kz-card' + (active ? ' is-on' : ''), 'aria-pressed': String(active),
          onclick: () => app.switchProduct(p.id),
        }, image, active && h('span', { class: 'kz-card-check', html: icon('check', 17) }),
        h('span', { class: 'kz-card-t' }, p.title), p.subtitle && h('span', { class: 'kz-card-s' }, p.subtitle));
        lazy(card, async () => {
          if (!card.isConnected || S.ui.panel !== 'catalog') return;
          const prod = active ? cur : await loadProduct(p.id).catch(() => null);
          if (!card.isConnected || S.ui.panel !== 'catalog') return;
          if (!prod) {
            image.innerHTML = icon('product', 32);
            return;
          }
          image.innerHTML = productThumb(prod, active ? S.doc.color : null);
        });
        return card;
      }));
      body.scrollTop = 0;
    }
  }

  function colors(body) {
    const palette = h('div', { class: 'kz-swatches', role: 'group' });
    renderProductColors(palette, S.product, S.doc.color, actions.setColor);
    body.replaceChildren(palette);
  }

  function photoThumb(e, assets, demo = false) {
    const box = [-e.w*.55, -e.h*.55, e.w*1.1, e.h*1.1].join(' ');
    return '<svg viewBox="' + box + '" aria-hidden="true">' + photoTemplateMarkup(e, assets, { demo }) + '</svg>';
  }

  // ---------- Шаблоны ----------
  function holidayTemplates() {
    const title = h('h4', null, 'Новогодние шаблоны');
    const note = h('p', { class: 'kz-note', 'aria-live': 'polite' });
    const grid = h('div', { class: 'kz-tpls kz-holiday-grid' });
    const choose = h('button', { type: 'button', class: 'kz-btn kz-btn-ghost kz-holiday-more', onclick: () => app.openPanel('catalog') }, 'Выбрать изделие');
    for (const template of HOLIDAY_TEMPLATES) {
      const thumb = h('span', { class: 'kz-tpl-img kz-holiday-preview', style: 'background:' + template.paper });
      const card = h('button', {
        type: 'button', class: 'kz-tpl', 'data-holiday-template': template.id, 'aria-label': template.title,
        async onclick() {
          if (card.getAttribute('aria-busy') === 'true') return;
          card.setAttribute('aria-busy', 'true');
          try { await app.addHolidayTemplate(template); }
          finally { card.removeAttribute('aria-busy'); }
        },
      }, thumb, h('span', { class: 'kz-tpl-t' }, template.title));
      grid.append(card);
      lazy(card, async () => {
        const preview = { w: template.w + 24, h: template.h + 30 };
        const { elements } = await createHolidayPrint(template, preview);
        if (thumb.isConnected) {
          thumb.innerHTML = `<svg viewBox="0 0 ${preview.w} ${preview.h}" aria-hidden="true">${elements.map(e => elementMarkup(e, {})).join('')}</svg>`;
        }
      });
    }
    refreshHoliday = () => {
      const supported = holidayProduct(S.product.id);
      const available = holidayArea(S.product.id, store.area());
      note.textContent = available ? 'Выберите принт и замените надпись.' : supported
        ? 'Выберите грудь или спину в областях печати.'
        : 'Эти принты подходят для футболок, худи и шопперов.';
      choose.hidden = supported;
      for (const card of grid.children) card.disabled = !available;
    };
    refreshHoliday();
    return [title, note, grid, choose];
  }

  function templates(body, { holidayOnly } = {}) {
    const holiday = holidayTemplates();
    if (holidayOnly) {
      const all = h('button', { type: 'button', class: 'kz-btn kz-btn-ghost kz-holiday-more', onclick: () => app.openPanel('templates') }, 'Все шаблоны');
      body.replaceChildren(...holiday, all);
      return;
    }
    const photos = h('div', { class: 'kz-tpls' });
    const samples = [
      ['letters', 'ПАПА', 'Для папы'], ['letters', 'МАМА', 'Для мамы'],
      ['letters', 'БАБУШКА', 'Для бабушки'], ['letters', 'ДЕДУШКА', 'Для дедушки'],
      ['archive', 'АЛЕКСАНДРОВИЧ', 'Отчество и портрет'], ['strip', 'PAPA', 'Семейная фотополоса'],
      ['letters', 'СЕСТРА', 'Для сестры'], ['letters', 'БРАТ', 'Для брата'],
      ['letters', 'ДЕД', 'ДЕД в фотографиях'],
    ];
    for (const [layout, word, title] of samples) {
      const warm = layout === 'archive' || layout === 'strip';
      const thumb = h('span', { class: 'kz-tpl-img kz-photo-card-art' + (warm ? ' warm' : '') });
      const card = h('button', { type: 'button', class: 'kz-tpl', 'data-photo-layout': layout, 'data-photo-word': word,
        onclick: () => app.editPhotoPrint({ layout, word }) }, thumb, h('span', { class: 'kz-tpl-t' }, title));
      photos.append(card);
      lazy(card, async () => {
        const area = { w: 280, h: 350 };
        const e = createPhotoTemplate(layout, area, word);
        e.ink = warm ? '#25201e' : '#faf4e9';
        await Promise.all(photoFonts(e).map(f => ensureFont(f, word, f === 'Dela Gothic One' ? 400 : 700)));
        thumb.innerHTML = photoThumb(e, {}, true);
      });
    }
    const posters = h('div', {class:'kz-tpls'});
    for (const [preset, [word]] of Object.entries(presets)) {
      if (!word) continue;
      const thumb = h('span', {class:'kz-tpl-img kz-photo-card-art'});
      const card = h('button', {type:'button', class:'kz-tpl', 'data-photo-layout':'collage', 'data-photo-word':word,
        onclick: () => app.editPhotoPrint({preset})}, thumb, h('span', {class:'kz-tpl-t'}, word));
      posters.append(card);
      lazy(card, async () => {
        const e = createCollage(preset, {w:280,h:350}, '#ffffff');
        await prepareType(e.composition.blocks[0]).catch(() => {});
        const frame = frameOf(e.composition);
        e.h = e.w * frame.h / frame.w;
        thumb.innerHTML = photoThumb(e, {}, true);
      });
    }
    body.replaceChildren(...holiday, h('h4', null, 'Постеры с фото'), posters, h('h4', null, 'Другие фотопринты'), photos);
  }

  // ---------- Фото ----------
  async function photoThumbAsset(source) {
    const {w,h} = source || {w:160,h:140};
    const c = document.createElement('canvas');
    const k = 192/Math.max(w,h);
    c.width = Math.max(1,w*k);
    c.height = Math.max(1,h*k);
    const ctx = c.getContext('2d');
    ctx.scale(k,k);
    if (source) {
      const img = new Image();
      img.src = source.src;
      try { await img.decode(); } catch { return source; }
      ctx.drawImage(img,0,0,w,h);
    } else {
      ctx.fillStyle = '#c9e6ff';
      ctx.fillRect(0,0,w,h);
      ctx.fillStyle = '#ffae4a';
      ctx.beginPath();
      ctx.arc(96,44,20,0,2*Math.PI);
      ctx.fill();
      ctx.fillStyle = '#7495ba';
      ctx.fill(new Path2D('M0 85L48 42L113 110H0Z'));
      ctx.fillStyle = '#296451';
      ctx.fill(new Path2D('M0 127Q70 110 160 56V140H0Z'));
    }
    return {src:c.toDataURL(),w,h};
  }
  function upload(body) {
    const drop = h('button', { class: 'kz-drop', onclick: () => app.pickFile() },
      h('span', { html: icon('upload', 28) }),
      h('b', null, 'Загрузить фото'),
      h('span', null, 'JPG, PNG или WEBP до 25 МБ'),
      h('span', { class: 'kz-note' }, 'или перетащите файл прямо на изделие'));
    const selected = store.selected();
    const photo = selected.length === 1 && selected[0].type==='image' ? selected[0] : null;
    const source = photo && S.doc.assets[photo.asset];
    const sample = photoThumbAsset(source);
    let active = photo?.frameId || photo?.mask;
    const clear = h('button',{class:'kz-btn kz-btn-ghost',onclick:()=>{
      actions.setPhotoFrame(photo.id,null);
      active = null;
      picker.draw();
    }},'Без рамки');
    const preferred = ['film','heart','stamp','ellipse','instant','stardust','arches','laurel'];
    const frames = photo?.locked || selected.length>1
      ? h('p',{class:'kz-note'},'Выберите одно незаблокированное фото для смены рамки.')
      : library({mode:'frames', items:[...preferred.map(id=>FRAMES.find(f=>f.id===id)),...FRAMES.filter(f=>!preferred.includes(f.id))], placeholder:'Сердце, плёнка, венок…', active:()=>active,
        async renderCard(frame, node) {
          const a = await sample;
          if (!node.isConnected) return;
          const {w,h} = photo || a;
          const e = {w,h,asset:'preview',id:'demo-'+frame.id,crop:photo?.crop,filter:photo?.filter,...framePatch(frame)};
          node.innerHTML = `<svg viewBox="${-w/2} ${-h/2} ${w} ${h}" aria-hidden="true">${imageMarkup(e,{preview:a})}</svg>`;
        },
        onPick(frame) {
          if (photo) {
            if (!actions.setPhotoFrame(photo.id,frame)) return false;
            active = frame.id;
            for (const card of frames.querySelectorAll('.kz-lib-card'))
              card.firstChild.setAttribute('aria-pressed',String(card.dataset.id===active));
            return true;
          }
          // Fresh input per choice, so a cancelled dialog can never carry a stale frame.
          return new Promise(resolve=>{
            const pick = h('input',{type:'file',accept:ACCEPT});
            pick.oncancel = ()=>resolve(false);
            pick.onchange = async ()=>resolve(!!(pick.files[0] && await actions.addImageFile(pick.files[0],null,frame)));
            pick.click();
          });
        },
      });
    body.replaceChildren(
      h('div',{class:'kz-frame-actions'},
        photo ? h('button',{class:'kz-btn kz-btn-ghost',onclick:()=>app.pickFile()},'Загрузить ещё фото') : drop,
        photo && !photo.locked ? clear : h('button',{class:'kz-btn kz-btn-ghost',onclick:()=>app.editPhotoPrint({preset:'blank'})},'Создать коллаж')),
      h('h4', null, 'Фото в рамке'),
      frames,
      h('section', { class: 'kz-sec kz-tips' },
        h('h4', null, 'Чтобы печать получилась чёткой'),
        h('ul', null,
          h('li', null, 'Берите исходник, а не картинку из мессенджера или скриншот'),
          h('li', null, 'PNG с прозрачным фоном — чтобы на ткани не было «квадрата»'),
          h('li', null, 'Конструктор покажет качество печати для каждой картинки'))),
    );
  }

  // ---------- Текст ----------
  function text(body, {mode='fonts'} = {}) {
    const sel = store.selected();
    const target = sel.length===1 && sel[0].type==='text' ? sel[0] : null;
    const add = h('button',{class:'kz-lib-add',onclick:()=>actions.addText()},'Добавить текст');
    const tabs = h('div',{class:'kz-lib-tabs'});
    const host = h('div');
    tabs.append(add);
    body.replaceChildren(tabs, host);
    if (target?.locked || sel.length>1) {
      body.replaceChildren(add,h('p',{class:'kz-note'},'Для изменения выберите одну незаблокированную надпись.'));
      return;
    }
    const phrase = (target?.text.trim() || 'Моя история').slice(0,40);
    const fit = h('button',{class:'kz-btn kz-btn-ghost',hidden:true,onclick:()=>actions.fitToArea()},'Вписать в область печати');
    if (target) {
      body.insertBefore(fit,host);
      const syncFit = () => {
        const a = store.area();
        const b = bounds([target]);
        fit.hidden = b.x>=0 && b.y>=0 && b.x2<=a.w && b.y2<=a.h;
      };
      syncFit();
      stopFit = store.subscribe(what=>{ if (what==='doc') syncFit(); });
    }
    const dark = actions.darkSurface();
    const show = next => {
      mode = next;
      const fonts = mode==='fonts';
      // Interleave collections so the first screen shows a range of styles.
      actions.cancelLibraryChoice();
      for (const btn of tabs.querySelectorAll('[data-mode]')) btn.setAttribute('aria-pressed',String(btn.dataset.mode===mode));
      const root = library({
        mode, items:fonts ? FONT_ITEMS : TEXT_STYLES.slice().sort((a,b) =>
          TEXT_STYLES.indexOf(a)%6 - TEXT_STYLES.indexOf(b)%6),
        groups:fonts ? FONT_CATS : undefined,
        filters:fonts ? [['cyr','Кириллица'],['bold','Есть жирный']] : [],
        placeholder:fonts ? 'Название или стиль шрифта' : 'Найти оформление',
        active:()=>fonts ? target?.font : null,
        async renderCard(item, sample) {
          if (fonts) {
            sample.style.fontFamily = fontStack(item.id);
            sample.style.fontWeight = item.hasBold && target?.weight>=600 ? '700' : '400';
            sample.textContent = supportsText(item.id,phrase) ? phrase : 'Нет букв О и П';
            await ensureFont(item.id,phrase,Number(sample.style.fontWeight));
            return;
          }
          if (dark) sample.classList.add('on-dark');
          const e = {...DEFAULT_TEXT, text:phrase, id:'sample-'+TEXT_STYLES.indexOf(item),
            align:'center', ...stylePatch(item,{text:phrase,size:20},dark)};
          e.tbox = await measureText(e);
          if (!sample.isConnected) return;
          e.lineW = e.tbox.lineW;
          const {w,h} = e.tbox;
          sample.innerHTML = `<svg viewBox="${-w/2-2} ${-h/2-2} ${w+4} ${h+4}" aria-hidden="true">${textMarkup(e)}</svg>`;
        },
        async onPick(item) {
          const success = await (fonts ? actions.applyFont(target?.id,item.id) : actions.applyTextStyle(target?.id,item));
          if (success && root.isConnected && S.ui.panel==='text') {
            for (const card of root.querySelectorAll('.kz-lib-card')) {
              card.firstChild.setAttribute('aria-pressed',String(card.dataset.id===item.id));
            }
          }
          return success;
        },
      });
      host.replaceChildren(root);
    };
    for (const [id,label] of [['fonts','Шрифты'],['styles','Стили']]) {
      tabs.append(h('button',{'data-mode':id,onclick:()=>show(id)},label));
    }
    show(mode);
  }

  // ---------- Элементы ----------
  const states = new Map();
  let picker, stopFit;
  function library(options) {
    picker?.destroy();
    const mode = options.key || options.mode;
    if (!states.has(mode)) {
      if (!states.has(options.mode)) states.set(options.mode,libraryState(options.mode));
      // Replacement has its own filters, but shares saved and recent artwork.
      if (mode!==options.mode) {
        const shared = states.get(options.mode);
        states.set(mode,{...libraryState(mode,null),get saved(){return shared.saved;},get recent(){return shared.recent;},
          use:id=>shared.use(id),star:id=>shared.star(id)});
      }
    }
    const state = states.get(mode);
    picker = createLibraryPicker({ ...options, state });
    const root = picker.root;
    requestAnimationFrame(() => {
      const body = root.closest('.kz-panel-body');
      if (body && state.scroll) body.scrollTop = state.scroll;
    });
    return root;
  }

  function elements(body,{replace}={}) {
    const original = replace && store.el(replace);
    const shapes = original?.type==='shape';
    const items = original ? (shapes ? SHAPE_ITEMS : STICKER_ITEMS) : [...SHAPE_ITEMS,...STICKER_ITEMS];
    const featured = ['tiara','art-laugh','art-hood','sparks','art-love','art-magic','slab','art-king','art-side-eye','angel','art-peace','art-punch'];
    const rank = item => featured.includes(item.id) ? featured.indexOf(item.id) : featured.length;
    const groups = [...new Set(items.flatMap(item=>item.categories))];
    const quick = h('div',{class:'kz-lib-tabs'});
    const root = library({
      mode:'elements', key:original ? shapes?'replaceShapes':'replaceStickers' : 'elements',
      items:[...items].sort((a,b)=>rank(a)-rank(b)), groups,
      placeholder:'Кот, звезда, корона…',
      quick, shortcuts:original ? [] : ['Смайлики','Мемы','Короны','Звёзды'],
      renderCard(item, sample) {
        if (item.type==='shape') sample.innerHTML = shapeIcon(item.id);
        else sample.append(h('img',{src:stickerURL(item.stickerId,true),alt:'',decoding:'async'}));
      },
      async onPick(item) {
        if (item.type==='shape') {
          if (!replace) return actions.addShape(item.id);
          if (!actions.replaceShape(replace,item.id)) return false;
        } else if (!await actions.placeSticker(item.stickerId,replace)) return false;
        if (replace && S.ui.panel==='elements') app.openPanel(null);
        return true;
      },
    });
    body.replaceChildren(original ? h('b',null,shapes?'Заменить фигуру':'Заменить рисунок') : quick,root);
  }

  // ---------- Слои ----------
  const placementViews = new WeakMap();
  function placements(body) {
    let view = placementViews.get(body);
    if (!view) {
      const list = h('div', { class: 'kz-placement-list' });
      const empty = h('p', { class: 'kz-note' }, 'Здесь появятся ваши принты.');
      view = { list, empty, rows: new Map() };
      placementViews.set(body, view);
      body.replaceChildren(h('h3', null, 'Нанесения'), list, empty);
    }
    const focusedRow = body.contains(document.activeElement) ? document.activeElement : null;
    const alive = new Set();
    let index = 0;
    for (const side of S.product.sides) for (const area of side.areas) {
      const groups = new Map();
      const bg = S.doc.backgrounds[side.id + ':' + area.id];
      if (bg) groups.set('', []);
      for (const el of store.areaElements(side.id, area.id)) {
        if (el.hidden) continue;
        const group = el.placement || '';
        if (!groups.has(group)) groups.set(group, []);
        groups.get(group).push(el);
      }
      for (const [key, elements] of groups) {
        const id = side.id + ':' + area.id + ':' + key;
        alive.add(id);
        let row = view.rows.get(id);
        if (!row) {
          const mini = h('span', { class: 'kz-placement-img' }), name = h('b'), detail = h('small');
          const button = h('button', { class: 'kz-placement', 'data-placement': id,
            onclick: () => app.openPlacement(side.id, area.id, row.elements.map((e) => e.id)) },
            mini, h('span', null, name, detail), h('span', { html: icon('chevronRight', 14) }));
          row = { button, mini, name, detail };
          view.rows.set(id, row);
        }
        const background = (!key && bg) || '';
        const first = elements[0];
        const title = first?.placementName || elements.map((e) => e.type === 'image' ? S.doc.assets[e.asset]?.name || 'Изображение' : elementLabel(e)).join(' + ') || 'Фон';
        if (title !== row.name.textContent) row.name.textContent = title;
        const box = background ? area : bounds(elements);
        if (row.width !== box.w || row.height !== box.h || row.areaTitle !== area.title) {
          const size = area.title + ' · ' + (area.proofOnly ? 'эскиз для сверки' : dimensions(box));
          if (size !== row.detail.textContent) row.detail.textContent = size;
          row.width = box.w;
          row.height = box.h;
          row.areaTitle = area.title;
        }
        if (row.background !== background) row.mini.style.backgroundColor = row.background = background;
        const image = elements.find((e) => e.type === 'image');
        const thumb = image ? S.doc.assets[image.asset] : first?.type === 'photoPrint' ? contentSig(first)
          : first?.type === 'text' ? first.text.slice(0, 2) : first?.kind;
        const kind = image ? 'image' : first?.type;
        if (row.thumb !== thumb || row.kind !== kind || (kind === 'photoPrint' && row.assets !== S.doc.assets)) {
          if (image && thumb) row.mini.replaceChildren(h('img', { src: thumb.src, alt: '' }));
          else if (kind === 'photoPrint') row.mini.innerHTML = photoThumb(first, S.doc.assets);
          else if (kind === 'shape') row.mini.innerHTML = shapeIcon(first.kind);
          else row.mini.textContent = kind === 'text' ? thumb : '';
          Object.assign(row, { thumb, kind, assets: kind === 'photoPrint' ? S.doc.assets : null });
        }
        row.elements = elements;
        const active = S.ui.side === side.id && S.ui.area === area.id && elements.some((e) => S.ui.selection.includes(e.id));
        row.button.classList.toggle('is-on', active);
        if (view.list.children[index] !== row.button) view.list.insertBefore(row.button, view.list.children[index] || null);
        index++;
      }
    }
    for (const [id, row] of view.rows) if (!alive.has(id)) {
      row.button.remove();
      view.rows.delete(id);
    }
    if (view.list.hidden !== !index) view.list.hidden = !index;
    if (view.empty.hidden !== !!index) view.empty.hidden = !!index;
    if (focusedRow?.isConnected && focusedRow !== document.activeElement) focusedRow.focus({ preventScroll: true });
  }

  const layerViews = new WeakMap();
  function layers(body) {
    const side = store.side();
    let zones = body.querySelector('.kz-layers-zones');
    const signature = JSON.stringify([S.product.id, side.id, S.ui.selection, S.doc.elements.filter((e) => e.side === side.id)
      .map((e) => [e.id, e.area, e.type, e.asset, e.group, e.hidden, e.locked, elementLabel(e)])]);
    const previous = zones && layerViews.get(zones);
    if (previous?.doc === S.doc && previous.signature === signature) {
      placements(zones);
      previous.binder.sync();
      return;
    }
    const out = [];
    for (const a of side.areas) {
      const els = store.areaElements(side.id, a.id).slice().reverse();
      out.push(h('h4', { class: 'kz-layers-h' }, a.title, h('span', null, els.length ? String(els.length) : '')));
      if (!els.length) {
        out.push(h('p', { class: 'kz-note' }, 'Пока пусто'));
        continue;
      }
      const ul = h('ul', { class: 'kz-layers' });
      for (const e of els) {
        const on = S.ui.selection.includes(e.id);
        const li = h('li', {
          class: 'kz-layer' + (on ? ' is-on' : '') + (e.hidden ? ' is-hidden' : ''),
          draggable: 'true',
          onclick: (ev) => {
            if (ev.target.closest('button')) return;
            store.setUI({ area: e.area }, 'area');
            const multi = ev.ctrlKey || ev.metaKey || ev.shiftKey;
            store.select(multi ? (on ? S.ui.selection.filter((i) => i !== e.id) : [...S.ui.selection, e.id]) : [e.id]);
          },
          ondragstart: (ev) => ev.dataTransfer.setData('text/kz-layer', e.id),
          ondragover: (ev) => ev.preventDefault(),
          ondrop: (ev) => {
            ev.preventDefault();
            const id = ev.dataTransfer.getData('text/kz-layer');
            const src = store.el(id);
            if (!id || id === e.id || src?.area !== e.area) return;
            actions.moveLayer(id, e.id); // перенесённый слой встаёт над целевым
          },
        },
        h('span', { class: 'kz-layer-grip', html: icon('dots', 16) }),
        h('span', { class: 'kz-layer-ico', html: e.type === 'text' ? icon('text', 16) : e.type === 'image' ? `<img src="${S.doc.assets[e.asset]?.src}" alt="">` : icon(e.type === 'photoPrint' ? 'image' : 'shapes', 16) }),
        h('button', { class: 'kz-layer-t', 'aria-pressed': String(on),
          onclick: (ev) => {
            const same = S.ui.area === e.area;
            store.setUI({ area: e.area }, 'area');
            store.select(same && (ev.shiftKey || ev.ctrlKey || ev.metaKey) ? (on ? S.ui.selection.filter((id) => id !== e.id) : [...S.ui.selection, e.id]) : [e.id]);
          } }, e.group ? h('span', { class: 'kz-layer-group', title: 'В группе', html: icon('group', 14) }) : null, elementLabel(e)),
        h('input', { type: 'checkbox', checked: on, 'aria-label': 'Включить в выделение · ' + elementLabel(e), onclick: (ev) => {
          ev.stopPropagation();
          const ids = S.ui.area === e.area ? S.ui.selection : [];
          store.setUI({ area: e.area }, 'area');
          store.select(on ? ids.filter((id) => id !== e.id) : [...ids, e.id]);
        } }),
        h('button', { class: 'kz-ib', title: e.hidden ? 'Показать' : 'Скрыть', html: icon(e.hidden ? 'eyeOff' : 'eye', 16), onclick: () => actions.toggle('hidden', e.id) }),
        h('button', { class: 'kz-ib' + (e.locked ? ' is-on' : ''), title: e.locked ? 'Разблокировать' : 'Заблокировать', html: icon(e.locked ? 'lock' : 'unlock', 16), onclick: () => actions.toggle('locked', e.id) }));
        ul.append(li);
      }
      out.push(ul);
    }
    out.push(h('p', { class: 'kz-note' }, 'Перетаскивайте строки, чтобы менять порядок. Ctrl/Shift — выбрать несколько.'));
    zones ||= h('div', { class: 'kz-layers-zones' });
    const binder = createBinder();
    const background = h('details', { class: 'kz-layer-bg', open: body.querySelector('.kz-layer-bg')?.open },
      h('summary', null, 'Цвет фона'),
      color(binder, {
        get: () => S.doc.backgrounds[S.ui.side + ':' + S.ui.area] || 'none',
        set: value => actions.setBackground(value === 'none' ? null : value),
        allowNone: true, gesture: () => uid('bg'),
      }));
    binder.sync();
    layerViews.set(zones, { doc: S.doc, signature, binder });
    placements(zones);
    const chosen = store.selected();
    if (chosen.length > 1) {
      const grouped = chosen.every((e) => e.group && e.group === chosen[0].group);
      out.push(h('button', { class: 'kz-btn kz-btn-ghost', onclick: grouped ? actions.ungroup : actions.group }, grouped ? 'Разгруппировать' : 'Сгруппировать'));
    }
    out.push(background);
    if (S.product.measurementNote) out.push(h('p', { class: 'kz-note' }, S.product.measurementNote));
    body.replaceChildren(zones, ...out);
  }

  // ---------- Проекты ----------
  async function projects(body) {
    const open = h('div', { class: 'kz-row' },
      h('button', { class: 'kz-btn kz-btn-ghost', onclick: () => app.pickProjectFile(), html: icon('fileIn', 18) + '<span>Открыть файл проекта</span>' }));
    body.replaceChildren(open, h('p', { class: 'kz-note' }, 'Загрузка…'));
    let list = [];
    try {
      list = await listProjects();
    } catch {
      body.replaceChildren(open, h('p', { class: 'kz-note' }, 'Браузер не разрешает сохранять проекты. Разрешите хранилище сайта или откройте конструктор в обычной вкладке.'));
      return;
    }
    const items = list.map((p) =>
      h('li', { class: 'kz-proj' + (p.id === S.doc.id ? ' is-on' : '') },
        h('button', { class: 'kz-proj-open', onclick: () => app.openProject(p.id) },
          p.thumb ? h('img', { src: p.thumb, alt: '' }) : h('span', { class: 'kz-proj-ph' }),
          h('span', null, h('b', null, p.name || 'Проект'), h('small', null, new Date(p.updated).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })))),
        h('button', {
          class: 'kz-ib', title: 'Удалить проект', html: icon('trash', 16),
          onclick: async () => {
            if (!confirm(`Удалить проект «${p.name}»?`)) return;
            await deleteProject(p.id);
            if (p.id === S.doc.id) S.doc.id = null;
            projects(body);
          },
        })));
    body.replaceChildren(
      open,
      h('p', { class: 'kz-note' }, 'Проекты сохраняются в этом браузере автоматически.'),
      items.length ? h('ul', { class: 'kz-projs' }, items) : h('p', { class: 'kz-note' }, 'Сохранённых проектов пока нет.'),
    );
  }

  const RENDER = { catalog, colors, templates, upload, text, elements, layers, projects };
  return {
    refreshHoliday() { refreshHoliday?.(); },
    render(id, body, opts) {
      refreshHoliday = null;
      picker?.destroy();
      picker = null;
      stopFit?.();
      stopFit = null;
      io?.disconnect();
      RENDER[id]?.(body,opts);
      if (!id) body.replaceChildren();
    },
  };
}
