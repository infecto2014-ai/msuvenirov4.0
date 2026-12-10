self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

const dialogIdPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

self.addEventListener('push', event => {
  let dialogId;
  try { dialogId = event.data?.json()?.dialogId; } catch { /* Show the inbox for unrecognised payloads. */ }
  const id = typeof dialogId === 'string' && dialogIdPattern.test(dialogId) ? dialogId : '';
  event.waitUntil(self.registration.showNotification('Новое сообщение', {
    body: 'Мастерская сувениров', tag: id || 'workshop-inbox', data: { dialogId: id },
    icon: '/operator/icon-192.png',
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const id = event.notification.data?.dialogId;
  const url = new URL('./', self.registration.scope);
  if (typeof id === 'string' && dialogIdPattern.test(id)) url.searchParams.set('dialog', id);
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
        existing.postMessage({ type: 'open-dialog', dialogId: url.searchParams.get('dialog') }, [channel.port2]);
        const handled = await opened;
        channel.port1.close();
        if (!handled) await existing.navigate(url.href);
        return;
      } catch { /* The window can close between enumeration and focus. */ }
    }
    await self.clients.openWindow(url.href);
  })());
});

// Authenticated data always travels over the network.
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.origin === self.location.origin && url.pathname.startsWith('/operator/') && event.request.method === 'GET') {
    event.respondWith(fetch(event.request, { cache: 'no-store' }));
  }
});
