// Bump with each operator UI release. Only these public, unpersonalised files
// belong here. Never use a request URL with a dialog ID as a cache key.
const cachePrefix = 'msuv-operator-static-';
const cacheName = cachePrefix + 'v2';
const root = self.registration.scope;
const files = new Set([
  '', 'start.js', 'app.js', 'orders.js', 'app.css', 'notifications.js', 'brand/logo-white.svg',
  'brand/onest-cyrillic.woff2', 'brand/onest-latin.woff2', 'brand/oswald-ui.woff2',
].map(file => new URL(file, root).href));

async function installShell() {
  const cache = await caches.open(cacheName);
  const requests = Array.from(files, url => new Request(url, {
    credentials: 'omit', cache: 'reload', redirect: 'error',
  }));
  await cache.addAll(requests);
}

self.addEventListener('install', event => {
  // A failed download or blocked storage must not disable push notifications.
  event.waitUntil(installShell().catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(Promise.all([
    self.clients.claim(),
    caches.keys().then(keys => Promise.all(keys
      .filter(key => key.startsWith(cachePrefix) && key !== cacheName)
      .map(key => caches.delete(key)))).catch(() => {}),
  ]));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.cache === 'reload' || request.cache === 'no-store') return;
  const url = new URL(request.url);
  const key = request.mode === 'navigate' && url.origin + url.pathname === root ? root : url.href;
  if (!files.has(key)) return;
  const cached = caches.match(key, { cacheName }).catch(() => null);
  // A first visit on a poor connection may have interrupted the initial fill.
  if (key === root && request.mode === 'navigate') {
    event.waitUntil(cached.then(hit => hit ? undefined : installShell()).catch(() => {}));
  }
  event.respondWith(cached.then(hit => hit || fetch(request)));
});

const dialogIdPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

self.addEventListener('push', event => {
  let dialogId, orderId;
  try { ({ dialogId, orderId } = event.data?.json() || {}); } catch { /* Show the inbox for unrecognised payloads. */ }
  const id = typeof dialogId === 'string' && dialogIdPattern.test(dialogId) ? dialogId : '';
  const order = typeof orderId === 'string' && dialogIdPattern.test(orderId);
  event.waitUntil(self.registration.showNotification(order ? 'Новая заявка' : 'Новое сообщение', {
    body: 'Мастерская сувениров', tag: order ? 'order-' + orderId : id || 'workshop-inbox',
    data: order ? { orderId } : { dialogId: id },
    icon: '/operator/icon-192.png',
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const id = event.notification.data?.dialogId;
  const order = event.notification.data?.orderId;
  const url = new URL('./', self.registration.scope);
  if (typeof order === 'string' && dialogIdPattern.test(order)) url.searchParams.set('order', order);
  else if (typeof id === 'string' && dialogIdPattern.test(id)) url.searchParams.set('dialog', id);
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find(client => {
      const current = new URL(client.url);
      return current.origin === url.origin && current.pathname === url.pathname;
    });
    if (existing) {
      try {
        await existing.focus();
        const channel = new MessageChannel();
        const opened = new Promise(resolve => {
          const timer = setTimeout(() => resolve(false), 1200);
          channel.port1.onmessage = event => {
            clearTimeout(timer);
            resolve(event.data === 'opened');
          };
        });
        existing.postMessage(url.searchParams.has('order') ? { type: 'open-order', orderId: order }
          : { type: 'open-dialog', dialogId: url.searchParams.get('dialog') }, [channel.port2]);
        const handled = await opened;
        channel.port1.close();
        if (!handled) await existing.navigate(url.href);
        return;
      } catch { /* The window can close between enumeration and focus. */ }
    }
    await self.clients.openWindow(url.href);
  })());
});
