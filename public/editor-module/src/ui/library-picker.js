import { h } from '../core/util.js';
import { findItems } from './library-search.js';

const button = (label, onclick, attrs) => h('button', { type:'button', onclick, ...attrs }, label);

export function createLibraryPicker({ items, state, mode, placeholder, onPick, renderCard, active, groups, filters = [], quick, shortcuts = [] }) {
  const q = h('input', {type:'search', class:'kz-in', placeholder, 'aria-label':placeholder, value:state.query});
  const nav = h('div', {class:'kz-lib-nav'});
  const categories = h('div', {class:'kz-lib-groups', hidden:true});
  const status = h('div', {class:'kz-lib-status', 'aria-live':'polite'});
  const grid = h('div', {class:'kz-lib-grid'});
  const more = button('Показать ещё', () => {
    const start = state.page++ * 24;
    draw();
    grid.children[start]?.firstChild.focus();
  }, {class:'kz-btn kz-btn-ghost'});
  const root = h('div', {class:'kz-lib', 'data-mode':mode}, q, nav, categories, status, grid, more);
  const allGroups = groups || [...new Set(items.flatMap(item => item.categories))];
  const observer = new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) if (isIntersecting && target.isConnected) {
      observer.unobserve(target);
      target.showSample?.();
    }
  }, {rootMargin:'60px'});
  function change(patch) {
    Object.assign(state, {page:1, scroll:0}, patch);
    categories.hidden = true;
    q.value = state.query;
    draw();
  }
  function toggleGroups() {
    categories.hidden = !categories.hidden;
    nav.lastChild.setAttribute('aria-expanded', String(!categories.hidden));
    if (!categories.hidden) categories.firstChild.focus({preventScroll:true});
  }
  function draw() {
    observer.disconnect();
    const focused = document.activeElement;
    const index = [...nav.children].indexOf(focused);
    const list = findItems(items,state);
    for (const btn of quick?.children || []) btn.setAttribute('aria-pressed',String(btn.textContent===state.category));
    const collection = (label, key) => button(label, () => change({collection:key, category:''}),
      {'aria-pressed':String(state.collection === key && (!!key || !state.category))});
    nav.replaceChildren(collection('Все',''), collection('Избранное','saved'), collection('Недавние','recent'),
      button(state.category || 'Категории', toggleGroups, {'aria-label':state.category ? 'Категории · '+state.category : 'Категории','aria-expanded':String(!categories.hidden),'aria-pressed':String(!!state.category)}));
    if (index >= 0) nav.children[index].focus({preventScroll:true});
    const choose = category => { change({category}); nav.lastChild.focus({preventScroll:true}); };
    const counts = new Map();
    for (const item of findItems(items,{...state, category:''})) {
      for (const group of item.categories) counts.set(group, (counts.get(group)||0)+1);
    }
    categories.replaceChildren(...['', ...allGroups].map(g => button(g ? g+' · '+(counts.get(g)||0) : 'Все категории',
      () => choose(g), {'aria-pressed':String(g === state.category)})));
    status.replaceChildren(h('span', null, 'Найдено: '+list.length),
      ...filters.map(([key,title]) => button(title, () => {
        change({[key]:!state[key]});
        status.querySelector('[data-filter='+key+']').focus();
      }, {'data-filter':key,'aria-pressed':String(!!state[key])})));
    const cards = list.slice(0, state.page*24).map(item => {
      const sample = h('span', {class:'kz-lib-sample'});
      const pick = button([sample,h('span',{class:'kz-lib-name'},item.title)], async () => {
        if (pick.getAttribute('aria-busy')==='true') return;
        pick.setAttribute('aria-busy','true');
        const result = await Promise.resolve(onPick(item)).finally(()=>pick.removeAttribute('aria-busy'));
        if (result !== false) {
          state.use(item.id);
          if (root.isConnected && state.collection === 'recent') draw();
        }
      }, {class:'kz-lib-pick', title:item.title, 'aria-label':item.title,
        'aria-pressed':String(active?.() === item.id)});
      const fav = state.saved.includes(item.id);
      const star = button(fav ? '★' : '☆', () => {
        state.star(item.id);
        draw();
        ([...grid.children].find(c=>c.dataset.id===item.id)?.lastChild || nav.children[1]).focus({preventScroll:true});
      }, {class:'kz-lib-star','aria-pressed':String(fav),'aria-label':'В избранное · '+item.title});
      sample.showSample = () => renderCard(item, sample);
      observer.observe(sample);
      return h('div',{class:'kz-lib-card','data-id':item.id},pick,star);
    });
    grid.replaceChildren(...cards);
    if (!cards.length) grid.append(h('div',{class:'kz-lib-empty'},
      h('p',null, state.collection && !state.query && !state.category ? 'Здесь пока пусто' : 'Ничего не нашлось'),
      state.category && button('Искать во всех категориях',()=>change({category:''})),
      button('Сбросить всё',()=>change({category:'',query:'',collection:'',bold:false,cyr:false}))));
    more.hidden = cards.length >= list.length;
  }
  for (const category of shortcuts) quick.append(button(category,()=>change({category,collection:''})));
  q.oninput = () => change({query:q.value});
  draw();
  return { root, draw, destroy() {
    observer.disconnect();
    state.scroll = root.closest('.kz-panel-body')?.scrollTop || 0;
  }};
}
