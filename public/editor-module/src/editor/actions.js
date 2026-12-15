// Команды редактора. Интерфейс вызывает только их — так проще добавлять
// новые кнопки и горячие клавиши, не трогая отрисовку.

import { uid, elementAABB, unionBox, isDarkColor } from '../core/util.js';
import { bounds, scaleElements } from './geometry.js';
import { productColor } from './canvas.js';
import { ensureFont, supportsText, FONT_ITEMS } from '../fonts/fonts.js';
import { stylePatch } from '../elements/text-styles.js';
import { DEFAULT_TEXT, createText, measureText, textStyleProps } from '../elements/text.js';
import { createShape } from '../elements/shapes.js';
import { createHolidayPrint, holidayArea } from '../elements/holiday-templates.js';
import { loadSticker } from '../elements/stickers.js';
import { framePatch } from '../elements/photo-frames.js';
import { createImage, prepareImage } from '../elements/image.js';
import { assetHolders } from '../core/storage.js';
import { duplicateOf } from '../elements/index.js';

export function createActions(store, notify) {
  const S = store.state;
  let clipboard = null;

  const place = (e, at) => {
    const selection = store.selected();
    const target = selection[0];
    if (target?.placement && selection.every((item) => item.placement === target.placement)) {
      e.placement = target.placement;
      if (target.placementName) e.placementName = target.placementName;
    }
    e.side = S.ui.side;
    e.area = S.ui.area;
    const area = store.area();
    if (area.bottomInset != null && !at) e.y = Math.max(e.h / 2, area.h - area.bottomInset - e.h / 2);
    return e;
  };

  function copyElements(elements) {
    const groups = new Map();
    return elements.map((element) => {
      const copy = duplicateOf(element);
      if (copy.group) {
        if (!groups.has(copy.group)) groups.set(copy.group, uid('g'));
        copy.group = groups.get(copy.group);
      }
      return copy;
    });
  }

  /** Список выделенных — в порядке слоёв */
  const selIds = () => S.ui.selection.filter((id) => store.el(id));

  const waiting = new Set();
  let measurement = Promise.resolve(), rt;
  function remeasure(ids) {
    const doc = S.doc;
    const next = async () => {
      if (doc !== S.doc) return;
      await measureCurrent(ids, doc);
    };
    measurement = measurement.then(next, next);
    return measurement;
  }
  async function measureCurrent(ids, doc) {
    for (const id of ids) {
      const e = store.el(id);
      if (!e || e.type !== 'text') continue;
      const original = structuredClone(e);
      const tb = await measureText(original);
      const cur = store.el(id);
      if (S.doc !== doc || cur !== e || ['text','font','size','weight','italic','spacing','lineHeight','align','strokeWidth','curve','shadow'].some((key) => JSON.stringify(e[key]) !== JSON.stringify(original[key]))) continue;
      // lineW — ширина прямой строки, от неё считается радиус текста по дуге
      store.change(() => Object.assign(cur, { tbox: tb, w: tb.w * (cur.stretchX || 1), h: tb.h }, tb.lineW != null ? { lineW: tb.lineW } : {}), { history: false });
    }
  }

  let choice = 0;
  const stickerAssets = new WeakMap();
  store.subscribe(what => {
    if (['selection','load','area','side'].includes(what)) choice++;
  });
  const darkSurface = () => isDarkColor(S.doc.backgrounds[S.ui.side + ':' + S.ui.area] || productColor(S.product,S.doc));

  async function applyType(id, family, style) {
    const token = ++choice;
    const target = id && store.el(id);
    if (id && (!target || target.locked || target.type !== 'text')) return false;
    const e = target || DEFAULT_TEXT;
    if (!supportsText(family, e.text)) {
      notify('У этого шрифта нет заглавных О и П. Выберите другой шрифт.', 'warn');
      return false;
    }
    const weight = FONT_ITEMS.find(f=>f.id===family)?.hasBold ? e.weight : 400;
    const patch = style ? stylePatch(style,e,darkSurface()) : {font:family,weight};
    const loaded = await ensureFont(family, e.text, patch.weight);
    if (choice !== token || (id && (store.el(id)!==target || target.locked || !S.ui.selection.includes(id)))) return false;
    if (loaded === null) {
      notify('Шрифт не загрузился. Повторите выбор.', 'error');
      return false;
    }
    if (target) A.set(patch,{id});
    else await A.addText({...DEFAULT_TEXT,font:family,weight:patch.weight}, style ? patch : null);
    return true;
  }

  const A = {
    darkSurface,
    cancelLibraryChoice() { choice++; },
    applyFont: (id,family) => applyType(id,family),
    applyTextStyle: (id,style) => applyType(id,style.props.font,style),
    remeasure,
    flushMeasurements,

    resize(scale, trial = false) {
      const selected = store.selected();
      if (!selected.length || !Number.isFinite(scale) || scale <= 0 || selected.some((e) => e.locked)) return;
      const result = scaleElements(selected, scale);
      if (trial) return store.setUI({ trial: result }, 'trial');
      store.change(() => result.forEach((e) => Object.assign(store.el(e.id), e)));
    },
    acceptSize() {
      const result = S.ui.trial;
      if (result) store.change(() => result.forEach((e) => Object.assign(store.el(e.id), e)));
    },
    moveTo(axis, value) {
      const selected = store.selected();
      if (!selected.length || selected.some((e) => e.locked)) return;
      const b = bounds(selected);
      const delta = value - (axis === 'x' ? (b.x + b.x2) / 2 : (b.y + b.y2) / 2);
      store.change(() => selected.forEach((e) => { e[axis] += delta; }));
    },


    /** Новая надпись. style — готовый стиль текста (шрифт, цвет, дуга, тень…) */
    async addText(preset, style) {
      const a = store.area();
      const e = place(createText(a, preset));
      const under = S.doc.backgrounds[S.ui.side + ':' + S.ui.area] || productColor(S.product, S.doc);
      // стиль задан для своего кегля — обводку и тень подгоняем под размер области
      if (style) Object.assign(e, structuredClone(textStyleProps(style, e.size)));
      // на тёмном изделии или фоне — светлый текст, иначе его не видно
      if (!style && isDarkColor(under) && isDarkColor(e.fill)) e.fill = '#ffffff';
      store.change((d) => d.elements.push(e));
      store.select([e.id]);
      await remeasure([e.id]);
      return e;
    },

    async addHolidayTemplate(template) {
      const area = store.area();
      if (!holidayArea(S.product.id, area)) return false;
      const doc = S.doc, token = ++choice;
      const { side } = S.ui;
      try {
        const { elements, editId } = await createHolidayPrint(template, area);
        if (token !== choice || doc !== S.doc) return false;
        store.change(d => d.elements.push(...elements.map(e => ({ ...e, side, area: area.id }))));
        store.select([editId]);
        return true;
      } catch {
        if (token === choice) notify('Не удалось добавить шаблон. Попробуйте ещё раз.', 'error');
        return false;
      }
    },

    replaceShape(id,kind) {
      const old = store.el(id);
      if (!old || old.locked || old.type!=='shape') return false;
      const next = createShape(kind,store.area());
      const k = Math.min(old.w/next.w,old.h/next.h);
      const ink = old.fill!=='none' ? old.fill : old.stroke!=='none' ? old.stroke : darkSurface() ? '#ffffff' : '#16141b';
      A.set({kind,w:next.w*k,h:next.h*k,points:next.points,sides:next.sides,radius:next.radius*k,
        fill:next.fill==='none' ? 'none' : ink, stroke:next.fill==='none' ? ink : old.stroke,
        strokeWidth:next.fill==='none' ? old.strokeWidth||2 : old.fill==='none' ? 0 : old.strokeWidth},{id});
      return true;
    },

    addShape(kind) {
      const e = place(createShape(kind, store.area()));
      const under = S.doc.backgrounds[S.ui.side + ':' + S.ui.area] || productColor(S.product, S.doc);
      if (isDarkColor(under) && e.fill !== 'none' && isDarkColor(e.fill)) e.fill = '#ffffff';
      if (isDarkColor(under) && e.stroke && e.stroke !== 'none' && isDarkColor(e.stroke)) e.stroke = '#ffffff';
      store.change((d) => d.elements.push(e));
      store.select([e.id]);
    },

    savePhotoTemplate(draft, newAssets, existingId) {
      const original = existingId && store.el(existingId);
      if (existingId && (!original || original.locked)) return;
      const e = original ? { ...original } : place(structuredClone(draft),draft.composition ? draft : undefined);
      if (original) {
        if (draft.layout === 'collage') Object.assign(e,{x:draft.x,y:draft.y,composition:structuredClone(draft.composition)});
        for (const key of ['layout', 'word', 'caption', 'date', 'ink', 'mono', 'slots', 'typeface', 'captionFont', 'outlineWidth', 'letterColor', 'codeKind', 'codeValue', 'w', 'h']) e[key] = structuredClone(draft[key]);
      }
      store.change((d) => {
        Object.assign(d.assets, newAssets);
        if (original) d.elements[d.elements.indexOf(original)] = e;
        else d.elements.push(e);
      });
      store.select([e.id]);
      return e;
    },

    async placeSticker(stickerId,replaceId = null) {
      const doc = S.doc, token = ++choice;
      const old = replaceId && store.el(replaceId);
      if (replaceId && (!old?.stickerId || old.locked || old.type!=='image')) return false;
      try {
        // Only reuse originals loaded from our catalog, never trust imported metadata as an asset key.
        if (!stickerAssets.has(doc)) stickerAssets.set(doc,new Map());
        const cache = stickerAssets.get(doc);
        let id = cache.get(stickerId);
        const asset = (id && doc.assets[id]) || await loadSticker(stickerId);
        if (token!==choice || doc!==S.doc || (old && (old.locked || store.el(replaceId)!==old))) return false;
        id ||= uid('a');
        const area = store.area();
        const e = createImage(id,asset,area);
        const limit = .35*Math.min(area.w,area.h);
        const k = Math.min((old?.w || limit)/asset.w,(old?.h || limit)/asset.h);
        Object.assign(e,{w:asset.w*k,h:asset.h*k,stickerId});
        if (!old) place(e);
        store.change(d=>{
          d.assets[id] = asset;
          if (old) Object.assign(old,{asset:id,stickerId,crop:e.crop,w:e.w,h:e.h});
          else d.elements.push(e);
        });
        cache.set(stickerId,id);
        if (!old) store.select([e.id]);
        return true;
      } catch {
        if (token===choice) notify('Не удалось загрузить рисунок. Выберите его ещё раз.', 'error');
        return false;
      }
    },

    setPhotoFrame(id,frame) {
      const e = store.el(id);
      if (e?.type!=='image' || e.locked || S.ui.selection.length!==1 || S.ui.selection[0]!==id) return false;
      A.set(framePatch(frame),{id});
      return true;
    },

    async addImageFile(file, at, frame) {
      try {
        const asset = await prepareImage(file);
        const id = uid('a');
        const e = place(createImage(id, asset, store.area(), at), at);
        if (frame) Object.assign(e,framePatch(frame));
        store.change((d) => {
          d.assets[id] = asset;
          d.elements.push(e);
        });
        store.select([e.id]);
        if (asset.w < 1000 && asset.h < 1000) notify('Картинка небольшого размера: для чёткой печати не растягивайте её сильно', 'warn');
        return e;
      } catch (err) {
        notify(err.message || 'Не удалось добавить картинку', 'error');
      }
    },

    async replaceImage(id, file) {
      try {
        const asset = await prepareImage(file);
        const aid = uid('a');
        store.change((d) => {
          d.assets[aid] = asset;
          const e = store.el(id);
          delete e.stickerId;
          const k = Math.sqrt((e.w * e.h) / (asset.w * asset.h));
          Object.assign(e, { asset: aid, crop: { x: 0, y: 0, w: asset.w, h: asset.h }, w: asset.w * k, h: asset.h * k });
        });
      } catch (err) {
        notify(err.message, 'error');
      }
    },

    /** Изменить свойства выделенных (или одного id). merge — ключ жеста для ползунков. */
    set(props, { id, merge } = {}) {
      const ids = (id ? [id] : selIds()).filter((i) => !store.el(i)?.locked);
      if (!ids.length) return;
      store.change(() => ids.forEach((i) => Object.assign(store.el(i), props)), { merge });
      if (ids.some((i) => store.el(i)?.type === 'text') && ['text', 'font', 'size', 'weight', 'italic', 'spacing', 'lineHeight', 'align', 'strokeWidth', 'curve', 'shadow'].some((k) => k in props)) {
        remeasureSoon(ids);
      }
    },

    remove() {
      const ids = new Set(selIds().filter((id) => !store.el(id).locked));
      if (!ids.size) return;
      store.change((d) => (d.elements = d.elements.filter((e) => !ids.has(e.id))));
      store.select([]);
    },

    duplicate() {
      const list = S.doc.elements.filter((e) => S.ui.selection.includes(e.id));
      if (!list.length) return;
      const copies = copyElements(list);
      store.change((d) => d.elements.push(...copies));
      store.select(copies.map((e) => e.id));
    },

    copy() {
      const elements = S.doc.elements.filter((e) => S.ui.selection.includes(e.id));
      clipboard = {
        elements: structuredClone(elements),
        assets: Object.fromEntries(elements.flatMap(assetHolders).map((e) => [e.asset, structuredClone(S.doc.assets[e.asset])])),
      };
    },
    paste() {
      if (!clipboard?.elements.length) return;
      const assets = {}, mapped = new Map();
      const copies = copyElements(clipboard.elements).map((e) => {
        for (const holder of assetHolders(e)) {
          if (!clipboard.assets[holder.asset]) continue;
          if (!mapped.has(holder.asset)) {
            const source = clipboard.assets[holder.asset];
            const target = S.doc.assets[holder.asset];
            const id = !target || target.src === source.src ? holder.asset : uid('a');
            assets[id] = source;
            mapped.set(holder.asset, id);
          }
          holder.asset = mapped.get(holder.asset);
        }
        if (e.side !== S.ui.side || e.area !== S.ui.area) {
          delete e.placement;
          delete e.placementName;
        }
        return { ...e, side: S.ui.side, area: S.ui.area };
      });
      store.change((d) => { Object.assign(d.assets, assets); d.elements.push(...copies); });
      store.select(copies.map((e) => e.id));
    },

    /** Порядок слоёв внутри области: dir = 'up' | 'down' | 'top' | 'bottom' */
    order(dir) {
      const ids = new Set(selIds());
      if (!ids.size) return;
      store.change((d) => {
        const first = store.el([...ids][0]);
        const same = (e) => e.side === first.side && e.area === first.area;
        const layer = d.elements.filter(same);
        const others = d.elements.filter((e) => !same(e));
        const moved = layer.filter((e) => ids.has(e.id));
        const rest = layer.filter((e) => !ids.has(e.id));
        let res;
        if (dir === 'top') res = [...rest, ...moved];
        else if (dir === 'bottom') res = [...moved, ...rest];
        else {
          res = layer.slice();
          const step = dir === 'up' ? 1 : -1;
          const idx = res.map((e, i) => (ids.has(e.id) ? i : -1)).filter((i) => i >= 0);
          if (step > 0) idx.reverse();
          for (const i of idx) {
            const j = i + step;
            if (j < 0 || j >= res.length || ids.has(res[j].id)) continue;
            [res[i], res[j]] = [res[j], res[i]];
          }
        }
        d.elements = [...others, ...res];
      });
    },

    /** Поставить слой сразу над другим (перетаскивание в списке слоёв) */
    moveLayer(id, aboveId) {
      store.change((d) => {
        const e = d.elements.find((x) => x.id === id);
        d.elements = d.elements.filter((x) => x.id !== id);
        d.elements.splice(d.elements.findIndex((x) => x.id === aboveId) + 1, 0, e);
      });
    },

    toggle(prop, id) {
      const ids = id ? [id] : selIds();
      const v = !ids.every((i) => store.el(i)?.[prop]);
      store.change(() => ids.forEach((i) => (store.el(i)[prop] = v)));
      if (prop === 'hidden' && v) store.select(S.ui.selection.filter((i) => !ids.includes(i)));
    },

    separatePlacement(name) {
      const selected = store.selected();
      if (!selected.length || selected.some((e) => e.locked)) return;
      const id = uid('placement');
      store.change(() => selected.forEach((e) => Object.assign(e, { placement: id, placementName: name.trim() })));
    },
    group() {
      const ids = selIds();
      if (ids.length < 2) return;
      const g = uid('g');
      store.change(() => ids.forEach((i) => (store.el(i).group = g)));
      notify('Элементы сгруппированы', 'ok');
    },
    ungroup() {
      store.change(() => selIds().forEach((i) => delete store.el(i).group));
    },

    /** Выровнять по области печати: 'cx' | 'cy' | 'left' | 'right' | 'top' | 'bottom' */
    align(how) {
      const sel = store.selected();
      if (!sel.length) return;
      if (sel.some((e) => e.locked)) return;
      const a = store.area(S.ui.side, sel[0].area);
      const b = unionBox(sel.map(elementAABB));
      let dx = 0, dy = 0;
      if (how === 'cx') dx = a.w / 2 - (b.x + b.x2) / 2;
      if (how === 'cy') dy = a.h / 2 - (b.y + b.y2) / 2;
      if (how === 'left') dx = -b.x;
      if (how === 'right') dx = a.w - b.x2;
      if (how === 'top') dy = -b.y;
      if (how === 'bottom') dy = a.h - b.y2;
      store.change(() => sel.forEach((e) => ((e.x += dx), (e.y += dy))));
    },

    /** Вписать выделенное в область печати целиком */
    fitToArea() {
      const sel = store.selected();
      if (sel.length !== 1) return;
      const e = sel[0], a = store.area(S.ui.side, e.area);
      const b = elementAABB(e);
      const k = Math.min(a.w / (b.x2 - b.x), a.h / (b.y2 - b.y));
      if (e.locked) return;
      store.change(() => Object.assign(e, scaleElements(sel, k)[0], { x: a.w / 2, y: a.h / 2 }));
    },

    nudge(dx, dy) {
      const sel = store.selected().filter((e) => !e.locked);
      if (!sel.length) return;
      store.change(() => sel.forEach((e) => ((e.x += dx), (e.y += dy))), { merge: 'nudge' });
    },

    selectAll() {
      store.select(store.areaElements(S.ui.side, S.ui.area).filter((e) => !e.hidden).map((e) => e.id));
    },

    setBackground(color) {
      const k = S.ui.side + ':' + S.ui.area;
      store.change((d) => {
        if (color) d.backgrounds[k] = color;
        else delete d.backgrounds[k];
      });
    },

    setColor(id) {
      store.change((d) => (d.color = id), { what: 'color' });
      const warning = S.product.finishWarning?.(S.doc);
      if (warning) notify(warning);
    },
  };

  function flushMeasurements() {
    clearTimeout(rt);
    if (!waiting.size) return measurement;
    const ids = [...waiting];
    waiting.clear();
    return remeasure(ids);
  }
  function remeasureSoon(ids) {
    ids.forEach((id) => waiting.add(id));
    clearTimeout(rt);
    rt = setTimeout(flushMeasurements, 60);
  }

  return A;
}
