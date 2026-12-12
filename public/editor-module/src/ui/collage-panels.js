import { h, uid, clamp } from '../core/util.js';
import { ensureFont } from '../fonts/fonts.js';
import { families, weight } from '../elements/collage-type.js';
import { buildGrid, editGrid, shaped, styles, validateGrid, MAX_CELLS } from '../elements/collage-layout.js';
import { boxes, maskMarkup } from '../elements/collage-render.js';
import { blockBox, bottomOffset, makeBlock, emptySlot, names } from '../elements/collage-presets.js';
import { remapSlots } from './collage-draft.js';
import { printCodeError } from '../elements/print-codes.js';

export const btn = (title, onclick, on = false, cls = '') =>
  h('button', { type: 'button', class: cls + (on ? ' active' : ''), onclick }, title);
const row = (...children) => h('div', { class: 'cc-row' }, ...children);
const group = (...children) => h('div', { class: 'cc-group' }, ...children);
const note = (text) => h('p', null, text);
const heading = (text) => h('h3', null, text);
const more = (title, ...children) => h('details', null, h('summary', null, title), ...children);
const label = (title, ...controls) => h('label', null, title, ...controls);

function range(api, title, obj, key, min, max, step = 1) {
  const value = h('output', null, String(+obj[key].toFixed(2)));
  return label(
    title,
    value,
    h('input', {
      type: 'range',
      min,
      max,
      step,
      value: obj[key],
      oninput: (ev) => {
        api.checkpoint(ev.target);
        obj[key] = +ev.target.value;
        value.textContent = ev.target.value;
        api.paint();
      },
    }),
  );
}
function colors(api, obj, key, allowNone = false) {
  const values = ['#101010', '#ffffff', '#d72943', '#2458bc', '#f9b32d', '#663fa1'];
  return row(
    allowNone && btn('Без фона', () => api.change(() => (obj[key] = 'none')), obj[key] === 'none'),
    values.map((ink, i) =>
      h('button', {
        class: 'cc-color' + (ink === obj[key] ? ' chosen' : ''),
        style: 'background:' + ink,
        'aria-label': ['Чёрный', 'Белый', 'Красный', 'Синий', 'Жёлтый', 'Фиолетовый'][i],
        onclick: () => api.change(() => (obj[key] = ink)),
      }),
    ),
    h('input', {
      type: 'color',
      value: obj[key] === 'none' ? '#ffffff' : obj[key],
      'aria-label': 'Другой цвет',
      oninput: (ev) => {
        api.checkpoint(ev.target);
        obj[key] = ev.target.value;
        api.paint();
      },
      onchange: () => api.show(),
    }),
  );
}
function thumbs(api) {
  const { s, selectCell } = api;
  return h(
    'div',
    { class: 'cc-thumbs' },
    s.element.slots.map((slot, i) =>
      h(
        'button',
        {
          type: 'button',
          class: s.index === i ? 'active' : '',
          'aria-label': 'Кадр ' + (i + 1),
          onclick: () => selectCell(i),
        },
        slot.asset ? h('img', { src: api.source(slot.asset).src, alt: '' }) : '+',
        h('small', null, i + 1),
      ),
    ),
  );
}
function photoPanel(api) {
  const { s, change, pick, go, show } = api,
    e = s.element,
    a = e.slots,
    i = s.index,
    b = a[i];
  const n = a.filter((x) => x.asset).length,
    empty = a.findIndex((v) => !v.asset);
  const items = [heading('Заполнено ' + n + ' из ' + a.length)];
  if (n && empty >= 0)
    items.push(
      btn('Оставить только заполненные', () =>
        change(() => {
          const slots = a.filter((v) => v.asset);
          e.composition.grid = buildGrid(n);
          e.slots = slots;
          s.index = 0;
        }),
      ),
    );
  if (s.mode)
    return group(
      heading(s.mode === 'swap' ? 'Поменять местами' : 'Объединить кадры'),
      note('Нажмите на второй кадр.'),
      thumbs(api),
      btn('Отменить выбор', () => {
        s.mode = null;
        show();
      }),
    );
  if (empty >= 0)
    items.push(
      btn(
        a.length === 1 ? 'Выбрать фото' : 'Загрузить сразу',
        () => pick(b.asset ? empty : i, true),
        false,
        'cc-action',
      ),
    );
  if (!b.asset)
    items.push(
      note('Нажмите на плюс на изделии или выберите несколько фото. JPG, PNG или WebP до 25 МБ каждый.'),
      btn('Выбрать сетку', () => go(1)),
    );
  else {
    const swap = (j) =>
      change(() => {
        [a[i], a[j]] = [a[j], a[i]];
        s.index = j;
      });
    const main = boxes(e.composition)
      .map((v, i) => ({ i, area: v.w * v.h }))
      .sort((a, b) => b.area - a.area)[0].i;
    items.push(
      heading('Кадр ' + (i + 1)),
      note('Перемещайте снимок внутри рамки. Сведите или разведите два пальца для масштаба.'),
      row(
        btn('Заменить', () => pick(i)),
        btn('Убрать', () => change(() => (a[i] = { ...emptySlot(), mono: e.mono }))),
      ),
      range(api, 'Масштаб', b, 'zoom', 1, 8, 0.01),
      row(
        btn('Повернуть', () =>
          change(() => {
            b.turn = (b.turn + 1) % 4;
            [b.x, b.y] = [1 - b.y, b.x];
          }),
        ),
        btn(
          'Отразить',
          () =>
            change(() => {
              b.mirror = !b.mirror;
              b.x = 1 - b.x;
            }),
          b.mirror,
        ),
        btn('Ч/б', () => change(() => (b.mono = !b.mono)), b.mono),
      ),
      row(
        a.length > 1 &&
          btn('Поменять местами', () => {
            s.mode = 'swap';
            show();
          }),
        i !== main && btn('Сделать главным', () => swap(main)),
        empty >= 0 &&
          btn('Повторить в пустых', () =>
            change(() =>
              a.forEach((v, j) => {
                if (!v.asset) a[j] = { ...b };
              }),
            ),
          ),
        btn('Сбросить кадр', () => change(() => (a[i] = { ...emptySlot(), asset: b.asset, mono: e.mono }))),
      ),
    );
  }
  if (a.length > 1) items.push(more('Все кадры · ' + a.length, thumbs(api)));
  items.push(
    row(
      ...['Все цветные', 'Все ч/б'].map((title, i) =>
        btn(
          title,
          () =>
            change(() => {
              e.mono = !!i;
              for (const slot of [...a, ...s.reserve]) slot.mono = e.mono;
            }),
          a.every((x) => x.mono === !!i),
        ),
      ),
    ),
  );
  const extra = s.reserve.filter((v) => v.asset);
  if (extra.length)
    items.push(
      heading('Не размещены · ' + extra.length),
      note('Увеличьте сетку или нажмите на снимок, чтобы поставить его в выбранный кадр.'),
      h(
        'div',
        { class: 'cc-thumbs' },
        extra.map((v, j) =>
          h(
            'button',
            {
              'aria-label': 'Поместить фото ' + (j + 1),
              onclick: () =>
                change(() => {
                  const pos = s.reserve.indexOf(v),
                    { cellId, ...slot } = v;
                  s.reserve[pos] = { ...a[i], cellId };
                  a[i] = slot;
                }),
            },
            h('img', { src: api.source(v.asset).src, alt: '' }),
          ),
        ),
      ),
    );
  return group(...items);
}

const savedKey = 'ms-collage-layout-v1';
function gridPanel(api) {
  const { s, change, show, message } = api,
    c = s.element.composition,
    n = c.grid.cells.length,
    r = c.rect;
  if (s.mode) return photoPanel(api);
  function use(grid) {
    change(() => {
      remapSlots(s, grid);
      s.index = Math.min(s.index, grid.cells.length - 1);
    });
  }
  const count = (v) =>
    use(buildGrid(clamp(Math.round(v), 1, MAX_CELLS), c.grid.kind === 'custom' ? 'equal' : c.grid.kind));
  const split = (axis) => {
    try {
      use(editGrid(c.grid, { type: 'split', i: s.index, axis }));
    } catch (err) {
      message(err.message);
    }
  };
  const schemes = h('div', { class: 'cc-schemes' });
  for (const [kind, title] of Object.entries(styles)) {
    const grid = buildGrid(n, kind);
    if (grid.kind !== kind) continue;
    const paths = boxes({ ...c, grid, padding: 0, rect: { w: 100, h: 68 }, gap: 4 })
      .map((box) => maskMarkup(box, kind, 2))
      .join('');
    const button = btn(
      [
        h('span', { html: '<svg viewBox="0 0 100 68" aria-hidden="true" fill="currentColor">' + paths + '</svg>' }),
        title,
      ],
      () => use(grid),
      c.grid.kind === kind,
    );
    schemes.append(button);
  }
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(savedKey));
  } catch {}
  const save = () => {
    try {
      const cells = c.grid.cells.map(({ x, y, w, h }) => ({ id: uid('c'), x, y, w, h }));
      localStorage.setItem(savedKey, JSON.stringify({ kind: c.grid.kind, cells }));
      show();
      message('Сетка сохранена на этом устройстве без фотографий.');
    } catch {
      message('Браузер запретил сохранение сетки.');
    }
  };
  const reset = () => use(buildGrid(n));
  const divider = shaped(c.grid)
    ? note('Выберите прямоугольную схему, чтобы делить и объединять ячейки.')
    : group(
        heading('Кадр ' + (s.index + 1)),
        note(
          'Нажмите «+», чтобы добавить фото. Для выбора ячейки нажмите рядом с плюсом. Зелёные точки двигают границы.',
        ),
        row(
          btn('Разделить ↔', () => split('x')),
          btn('Разделить ↕', () => split('y')),
          n > 1 &&
            btn('Объединить', () => {
              s.mode = 'merge';
              show();
            }),
        ),
      );
  const size = (name, key) =>
    label(
      name,
      h('input', {
        type: 'number',
        min: 60,
        max: 1200,
        value: r[key],
        onchange: (ev) => change(() => (r[key] = clamp(Math.round(+ev.target.value), 60, 1200))),
      }),
    );
  return group(
    heading('Фотографии'),
    h(
      'div',
      { class: 'cc-count' },
      [1, 2, 3, 4, 5, 6, 7, 8, 9].map((v) => btn(String(v), () => count(v), n === v)),
      h(
        'select',
        { 'aria-label': 'Число кадров', onchange: (ev) => count(+ev.target.value) },
        n < 10 && h('option', { selected: true, disabled: true }, '10+'),
        Array.from({ length: MAX_CELLS - 9 }, (_, i) =>
          h('option', { value: i + 10, selected: n === i + 10 }, i + 10),
        ),
      ),
    ),
    schemes,
    divider,
    more('Выбрать кадр', thumbs(api)),
    row(
      btn('Сохранить сетку', save),
      validateGrid(saved) && btn('Моя сетка', () => use(saved)),
      btn('Сброс', reset),
    ),
    heading('Пропорции'),
    row(
      ['1:1', '4:5', '3:4', '4:3', '16:9', '3:1'].map((title) => {
        const [x, y] = title.split(':').map(Number);
        return btn(
          title,
          () =>
            change(() => {
              r.w = 360;
              r.h = Math.round((360 * y) / x);
            }),
          Math.abs(r.h - (r.w * y) / x) < 1,
        );
      }),
    ),
    note('Тяните за край или угол сетки на изделии. Размер можно задать и в условных единицах.'),
    row(size('Ширина', 'w'), size('Высота', 'h')),
    btn('Вписать в область печати', api.fit),
    range(api, 'Между кадрами', c, 'gap', 0, 30),
    range(api, 'По краям', c, 'padding', 0, 24),
    !shaped(c.grid) && range(api, 'Скругление', c, 'radius', 0, 80),
    heading('Фон сетки'),
    colors(api, c, 'background', true),
  );
}

const isCode = (b) => ['qr', 'barcode'].includes(b.kind);
export const tabOf = (b) => (b?.font ? 2 : 3);
function fonts(api, b) {
  const list = h('div', { class: 'cc-fonts' });
  const el = more('Шрифт · ' + b.font, list);
  el.ontoggle = () => {
    if (!el.open || list.childElementCount) return;
    const groups = ['Все', 'Жирные', 'Спокойные', 'С засечками', 'Рукописные'];
    const examples = h('div', { class: 'cc-fonts' });
    const filter = h(
      'select',
      { 'aria-label': 'Стиль шрифта', onchange: refresh },
      groups.map((v) => h('option', null, v)),
    );
    const search = h('input', {
      type: 'search',
      placeholder: 'Поиск шрифта',
      'aria-label': 'Поиск шрифта',
      oninput: refresh,
    });
    list.append(row(search, filter), examples);
    function refresh() {
      examples.replaceChildren();
      for (const [i, font] of families.entries()) {
        const group = i < 5 ? 1 : i < 11 ? 2 : i < 13 ? 3 : 4;
        if (
          (filter.selectedIndex && filter.selectedIndex !== group) ||
          !font.toLowerCase().includes(search.value.toLowerCase())
        )
          continue;
        const text = b.text || 'Моя семья';
        const sample = h('span', { style: 'font-family:"' + font + '";font-weight:' + weight(font) }, text);
        examples.append(
          btn(
            [font, sample],
            () =>
              api.change(() => {
                b.font = font;
                api.measure(b);
              }),
            font === b.font,
          ),
        );
        ensureFont(font, text, weight(font));
      }
      if (!examples.childElementCount) examples.append(note('Шрифт не найден. Попробуйте другое название.'));
    }
    refresh();
  };
  return el;
}
function repetitions(api, b, c) {
  const { s, change } = api,
    a = c.blocks;
  async function split() {
    await api.measure(b);
    if (a[s.block] !== b || b.repeat === 1) return;
    const box = blockBox(b, c.rect);
    if (a.length + b.repeat > 33) return api.message('Слишком много деталей. Удалите лишние.');
    change(() => {
      const rows = box.rows.map((r, i) => ({
        ...b,
        id: uid('b'),
        repeat: 1,
        series: b.id,
        outline: i > 0 || b.outline,
        anchor: 'free',
        x: box.cx,
        y: box.y + (r.top + r.bottom) / 2,
      }));
      a.splice(s.block, 1, ...rows);
    });
  }
  const linked = b.series ? a.filter((v) => v.series === b.series) : [];
  function combine() {
    const text =
      'Собрать ' +
      linked.length +
      ' строки в один заголовок «' +
      b.text +
      '»? Строки получат оформление выбранной надписи.';
    if (!confirm(text)) return;
    change(() => {
      c.blocks = a.filter((v) => !linked.includes(v) || v === b);
      s.block = c.blocks.indexOf(b);
      delete b.series;
      const mid = linked.map((v) => blockBox(v, c.rect)).sort((a, b) => a.y - b.y);
      const first = mid[0],
        last = mid.at(-1);
      Object.assign(b, {
        outline: false,
        repeat: linked.length,
        stroke: b.stroke || 1.1,
        anchor: 'free',
        x: first.cx,
        y: (first.y + last.y + last.h) / 2,
      });
    });
  }
  return group(
    row(
      [1, 2, 3].map((n) =>
        btn(
          n === 1 ? 'Одна строка' : n === 2 ? 'Две' : 'Три',
          () =>
            change(() => {
              b.repeat = n;
              if (n > 1) b.stroke ||= 1.1;
            }),
          b.repeat === n,
        ),
      ),
    ),
    row(
      btn(
        'Контур',
        () =>
          change(() => {
            b.outline = !b.outline;
            if (b.outline) b.stroke ||= 1.1;
          }),
        b.outline,
      ),
      b.repeat > 1 && btn('Разделить строки', split),
      linked.length > 1 && linked.length <= 3 && !linked.some((v) => v.locked) && btn('Собрать обратно', combine),
    ),
    (b.repeat > 1 || b.outline) && range(api, 'Толщина контура', b, 'stroke', 0.2, 6, 0.1),
    more(
      'Интервалы',
      range(api, 'Между буквами', b, 'tracking', 0, 32),
      b.repeat > 1 && range(api, 'Между строками', b, 'spacing', 0, 80),
    ),
  );
}
function position(api, b, c) {
  const { s, change } = api;
  function align(i) {
    const box = blockBox(b, c.rect);
    change(() =>
      Object.assign(b, { anchor: 'free', x: [box.w / 2, c.rect.w / 2, c.rect.w - box.w / 2][i], y: box.cy }),
    );
  }
  function reorder(by) {
    change(() => {
      const a = c.blocks;
      a.splice(s.block, 1);
      s.block += by;
      a.splice(s.block, 0, b);
    });
  }
  return group(
    row(['Слева', 'По центру', 'Справа'].map((name, i) => btn(name, () => align(i)))),
    row(
      s.block > 0 && btn('На слой ниже', () => reorder(-1)),
      s.block < c.blocks.length - 1 && btn('На слой выше', () => reorder(1)),
    ),
    btn('Вернуть положение', () =>
      change(() => Object.assign(b, { anchor: b.kind === 'title' ? 'above' : 'below', y: b.home || 0 })),
    ),
  );
}
function blockPanel(api) {
  const { s, change, selectBlock } = api,
    e = s.element,
    c = e.composition,
    a = c.blocks,
    b = a[s.block],
    text = s.tab === 2;
  const items = [];
  function add(kind) {
    if (a.length >= 32) return api.message('В одном коллаже может быть до 32 деталей.');
    const next = makeBlock(kind, e.ink);
    if (next.font) next.text = kind === 'date' ? '' : names[kind];
    const above = kind === 'title';
    if (!above) next.home = next.y = Math.min(1800, bottomOffset(c));
    if (above && a.some((v) => v.anchor === 'above')) {
      next.anchor = 'free';
      next.y = c.rect.h / 2;
      next.x = c.rect.w / 2;
    }
    change(() => {
      a.push(next);
      s.block = a.length - 1;
      s.tab = tabOf(next);
      if (next.font) api.measure(next);
    });
    api.focusText();
  }
  const choices = text ? ['title', 'caption', 'date'] : ['line', 'star', 'heart', 'barcode', 'qr'];
  const list = a.map((v, i) => {
    const label = v.text && !isCode(v) ? v.text : names[v.kind];
    const index = v.series ? a.filter((b) => b.series === v.series).indexOf(v) + 1 : null;
    return tabOf(v) === s.tab && btn(index ? index + ' · ' + label : label, () => selectBlock(i), v === b);
  });
  if (list.some(Boolean)) items.push(row(...list));
  if (!b || tabOf(b) !== s.tab) items.push(heading(text ? 'Добавить надпись' : 'Добавить деталь'));
  else {
    if (!b.locked) {
      if (b.font || isCode(b)) {
        const field = h('input', {
          'data-text': '',
          type: 'text',
          value: b.text,
          maxLength: b.kind === 'barcode' ? 24 : b.kind === 'qr' ? 500 : 80,
          placeholder: b.kind === 'date' ? 'ДД.ММ.ГГГГ' : isCode(b) ? 'Введите данные' : 'Ваш текст',
          oninput: (ev) => {
            api.checkpoint(ev.target);
            b.text = ev.target.value;
            const selected = ev.target.closest('.cc-group').querySelector('.cc-row button.active');
            if (selected && !isCode(b)) selected.textContent = b.text || names[b.kind];
            if (b.font) api.measure(b);
            else {
              err.textContent = printCodeError(b.kind, b.text);
              api.paint();
            }
          },
        });
        const err = note(isCode(b) ? printCodeError(b.kind, b.text) : '');
        items.push(label(names[b.kind], field), err);
        if (b.kind === 'barcode')
          items.push(btn('Заменить на QR для кириллицы', () => change(() => (b.kind = 'qr'))));
      } else items.push(heading(names[b.kind]));
      if (b.font) items.push(fonts(api, b));
      if (!isCode(b)) items.push(colors(api, b, 'ink'));
      items.push(range(api, 'Размер', b, 'size', 4, Math.max(b.size, b.font ? 180 : 600)));
      if (b.font) items.push(repetitions(api, b, c));
      items.push(position(api, b, c));
    } else items.push(note('Элемент закреплён. Снимите закрепление, чтобы изменить его.'));
    items.push(
      row(
        btn(b.locked ? 'Открепить' : 'Закрепить', () => change(() => (b.locked = !b.locked))),
        !b.locked &&
          btn(
            'Удалить',
            () =>
              change(() => {
                a.splice(s.block, 1);
                s.block = -1;
              }),
            false,
            'cc-danger',
          ),
      ),
    );
  }
  items.push(row(choices.map((k) => btn('+ ' + names[k], () => add(k)))));
  return group(...items);
}
export function renderPanel(api) {
  return [photoPanel, gridPanel, blockPanel, blockPanel][api.s.tab](api);
}
