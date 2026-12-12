const normalize = s => s.toLowerCase().replace(/ё/g, 'е').replace(/[-\s]+/g, ' ').trim();

export function findItems(items, state) {
  const q = normalize(state.query || '');
  const words = q.split(' ');
  const ids = state.collection && state[state.collection];
  const matches = items.filter(item => {
    if (ids && !ids.includes(item.id)) return false;
    if (state.category && !item.categories.includes(state.category)) return false;
    if (state.bold && !item.hasBold || state.cyr && !item.cyr) return false;
    const index = normalize([item.title, ...item.categories, ...(item.tags || [])].join(' '));
    return words.every(w => index.includes(w));
  });
  const rank = item => normalize(item.title).startsWith(q) ? 0 : 1;
  return matches.sort((a,b) => rank(a) - rank(b) || (ids ? ids.indexOf(a.id) - ids.indexOf(b.id) : 0));
}

export function libraryState(name, storage) {
  const key = 'kz.library.v1.' + name;
  let previous;
  try {
    if (storage === undefined) storage = localStorage;
    previous = JSON.parse(storage.getItem(key));
  } catch { /* session only */ }
  const list = key => Array.isArray(previous?.[key]) ? previous[key].filter(id => typeof id === 'string') : [];
  const save = () => {
    try { storage.setItem(key, JSON.stringify({ saved:state.saved, recent:state.recent })); } catch { /* optional */ }
  };
  const state = {
    saved:list('saved'), recent:list('recent').slice(0,20),
    query:'', category:'', collection:'', page:1, scroll:0,
    use(id) {
      this.recent = [id, ...this.recent.filter(x => x !== id)].slice(0,20);
      save();
    },
    star(id) {
      this.saved = this.saved.includes(id) ? this.saved.filter(x => x !== id) : [id,...this.saved];
      save();
    },
  };
  return state;
}
