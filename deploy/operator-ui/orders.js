const byId = id => document.getElementById(id);
const money = amount => amount.toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + ' ₽';
const clock = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Kaliningrad', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
});

function node(tag, text, cls) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (cls) element.className = cls;
  return element;
}

function contactLink(method, value) {
  if (method === 'phone' && /^\+\d+$/.test(value)) return 'tel:' + value;
  if (method === 'email') return 'mailto:' + encodeURIComponent(value).replace('%40', '@');
  if (method === 'telegram') {
    const handle = value.replace(/^(?:@|(?:https:\/\/)?t\.me\/)/i, '');
    if (/^[a-z][a-z0-9_]{2,30}[a-z0-9]$/i.test(handle)) return 'https://t.me/' + handle;
  }
  if (method === 'max' && /^(?:https:\/\/)?max\.ru\/u\/[a-z0-9_-]+\/?$/i.test(value)) {
    return 'https://' + value.replace(/^https:\/\//i, '');
  }
}

function showContact(order) {
  const { contact, contactMethod } = order;
  const methods = { phone: 'Телефон', email: 'Почта', max: 'MAX', telegram: 'Telegram' };
  const block = node('section', '', 'order-contact');
  const label = node('small', methods[contactMethod] || 'Контакт');
  const href = contactLink(contactMethod, contact);
  const link = node(href ? 'a' : 'strong', contact);
  if (href) {
    link.href = href;
    link.rel = 'noreferrer';
    if (href.startsWith('https:')) link.target = '_blank';
  }
  const copy = node('button', 'Копировать', 'secondary');
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(contact);
      copy.textContent = 'Скопировано';
    } catch { copy.textContent = 'Выделите контакт'; }
    setTimeout(() => { copy.textContent = 'Копировать'; }, 2500);
  });
  block.append(label, link, copy);
  return block;
}

function showFiles({ id, attachments }) {
  const block = node('section', '', 'order-files');
  block.append(node('h3', 'Файлы · ' + attachments.length));
  attachments.forEach(({ name, size }, i) => {
    const link = node('a', '');
    link.href = '/operator/api/orders/' + id + '/files/' + (i + 1);
    link.download = name.replace(/[\x00-\x1f\x7f/\\\u202a-\u202e\u2066-\u2069]/g, '_');
    const caption = node('bdi', name.length > 58 ? name.slice(0, 38) + '…' + name.slice(-16) : name);
    link.title = name;
    const length = size < 1048576 ? Math.ceil(size / 1024) + ' КБ' : (size / 1048576).toFixed(1) + ' МБ';
    link.append(caption, node('small', length), node('strong', 'Скачать ↓'));
    block.append(link);
  });
  return block;
}

function showEstimate({ estimate, estimateTotal }) {
  const block = node('section', '', 'order-estimate');
  block.append(node('h3', 'Смета · ' + estimate.length));
  for (const [index, item] of estimate.entries()) {
    const row = node('div', '');
    row.append(node('strong', (index + 1) + '. ' + item.title));
    if (item.details) row.append(node('p', item.details));
    for (const print of [...item.prints || [], ...item.proofs || []]) {
      const size = print.w ? ' · ' + print.w + ' × ' + print.h + ' мм' : '';
      row.append(node('p', print.side + ' · ' + print.area + size + ' · ' + print.file));
    }
    const price = item.individual ? 'Индивидуальный расчёт' : money(item.total);
    row.append(node('b', item.qty + ' шт. · ' + price));
    block.append(row);
  }
  if (estimate.some(item => !item.individual)) {
    const label = estimate.some(item => item.individual) ? 'Рассчитанные позиции' : 'Предварительно';
    block.append(node('h3', label + ' · ' + money(estimateTotal)));
  }
  return block;
}

export function createOrders({ request, playNewMessage, messageDate, open }) {
  const list = byId('orders');
  const status = byId('orders-status');
  const title = byId('order-heading');
  const body = byId('order-body');
  const search = byId('order-search');
  const filter = byId('with-files');
  const alert = byId('new-order');
  let rows = [], version, current, listRead, detailRead, loaded, alertId;
  let filesOnly = false;

  function render() {
    const query = search.value.toLowerCase().trim().replace(/^№\s*/, '');
    const shown = rows.filter(row => (!filesOnly || row.files) &&
      [row.contact, row.id, row.title].some(value => value.toLowerCase().includes(query)));
    status.textContent = shown.length ? '' : !rows.length ? 'Пока нет заявок.' : 'Заявок по этим условиям нет.';
    const items = shown.map(row => {
      const li = node('li', '');
      const button = node('button', '', 'dialog order-row');
      button.dataset.id = row.id;
      button.setAttribute('aria-current', String(row.id === current));
      button.append(node('strong', row.contact), node('small', clock.format(row.at)),
        node('span', row.title || 'Заявка без комментария', 'preview'),
        node('small', '№ ' + row.id.slice(0, 8) + (row.items ? ' · Смета' : '')));
      if (row.files) button.append(node('span', 'Файлы · ' + row.files, 'badge'));
      button.addEventListener('click', () => open(row.id));
      li.append(button);
      return li;
    });
    list.replaceChildren(...items);
  }

  search.addEventListener('input', render);
  filter.addEventListener('click', () => {
    filesOnly = !filesOnly;
    filter.setAttribute('aria-pressed', String(filesOnly));
    render();
  });
  byId('order-back').addEventListener('click', () => open(null));
  alert.addEventListener('click', () => open(alertId));

  async function detail() {
    if (!current || loaded || detailRead) return;
    const controller = detailRead = new AbortController();
    try {
      const order = await request('/' + current, { resource: 'orders', controller });
      if (controller !== detailRead || order.id !== current) return;
      const content = node('article', '');
      content.append(node('time', messageDate.format(order.at) + ' · Калининград'), showContact(order));
      if (order.comment) content.append(node('p', order.comment, 'order-comment'));
      if (order.attachments.length) content.append(showFiles(order));
      if (order.estimate.length) content.append(showEstimate(order));
      if (!order.attachments.length) content.append(node('small', 'Без вложений'));
      body.replaceChildren(content);
      loaded = true;
    } catch (error) {
      if (controller !== detailRead) return;
      loaded = error.status === 404;
      body.textContent = loaded ? 'Заявка больше недоступна.' : 'Не удалось открыть заявку. Пробуем ещё раз…';
    } finally { if (controller === detailRead) detailRead = null; }
  }

  function select(id) {
    const previous = current;
    current = id;
    detailRead?.abort();
    detailRead = null;
    loaded = false;
    document.body.classList.toggle('has-order', Boolean(id));
    title.textContent = id ? 'Заявка № ' + id.slice(0, 8) : 'Выберите заявку';
    body.textContent = id ? 'Загружаем заявку…' : 'Здесь появятся контакт, комментарий, смета и файлы.';
    body.scrollTop = 0;
    for (const button of list.querySelectorAll('button')) {
      button.setAttribute('aria-current', String(button.dataset.id === id));
    }
    if (id) {
      if (alertId === id) alert.hidden = true;
      title.focus();
      void detail();
    } else if (previous && !byId('order-list').hidden) {
      (list.querySelector('[data-id="' + previous + '"]') || byId('orders-tab')).focus();
    }
  }

  async function refresh() {
    void detail();
    if (listRead) return;
    const controller = listRead = new AbortController();
    if (!version) status.textContent = 'Загружаем заявки…';
    try {
      const result = await request(version ? '?version=' + version : '', { resource: 'orders', controller });
      if (controller !== listRead) return;
      if (!result.orders) {
        if (status.dataset.failed) render();
        delete status.dataset.failed;
        return;
      }
      const known = new Set(rows.map(row => row.id));
      const added = version && result.orders.find(row => !known.has(row.id));
      if (added && added.id !== current) {
        alertId = added.id;
        alert.textContent = 'Новая заявка № ' + added.id.slice(0, 8) + ' · Открыть →';
        alert.hidden = false;
        playNewMessage();
      }
      rows = result.orders;
      if (!rows.some(row => row.id === alertId)) alert.hidden = true;
      if (current && known.has(current) && !rows.some(row => row.id === current)) open(null);
      version = result.version;
      delete status.dataset.failed;
      byId('orders-count').textContent = rows.length;
      render();
    } catch {
      if (controller !== listRead) return;
      status.dataset.failed = 'true';
      status.textContent = 'Не удалось обновить заявки. Пробуем ещё раз…';
    } finally { if (controller === listRead) listRead = null; }
  }

  function cancel() {
    listRead?.abort();
    detailRead?.abort();
    listRead = detailRead = null;
  }

  function clear() {
    cancel();
    current = version = alertId = undefined;
    rows = [];
    list.replaceChildren();
    body.replaceChildren();
    title.textContent = 'Выберите заявку';
    alert.hidden = true;
    alert.textContent = search.value = status.textContent = byId('orders-count').textContent = '';
    filesOnly = false;
    filter.setAttribute('aria-pressed', 'false');
    document.body.classList.remove('has-order');
  }
  return { refresh, select, cancel, clear };
}
