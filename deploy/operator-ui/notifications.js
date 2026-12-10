const button = document.getElementById('push-toggle');
const pushStatus = document.getElementById('push-status');
let registration;
let publicKey;
let subscription;
let enrolled = false;

function render(message) {
  pushStatus.textContent = message;
  button.textContent = enrolled ? 'Отключить уведомления' : 'Включить уведомления';
  button.disabled = !publicKey || !registration || Notification.permission === 'denied';
}

async function api(method, data) {
  const response = await fetch('/operator/api/push', {
    method, cache: 'no-store', credentials: 'same-origin',
    headers: data ? { 'Content-Type': 'application/json' } : {},
    body: data ? JSON.stringify(data) : undefined, signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error('push-api');
  return method === 'GET' ? response.json() : null;
}

function applicationKey(value) {
  const raw = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, char => char.charCodeAt(0));
}

function matchesServerKey(current) {
  const key = current?.options?.applicationServerKey;
  if (!key) return false;
  const stored = new Uint8Array(key);
  const expected = applicationKey(publicKey);
  return stored.length === expected.length && stored.every((byte, i) => byte === expected[i]);
}

export async function start() {
  enrolled = false;
  button.disabled = true;
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    button.hidden = true;
    pushStatus.textContent = 'Для уведомлений на iPhone добавьте кабинет на экран «Домой» и откройте с иконки. На Android откройте кабинет в браузере с поддержкой уведомлений.';
    return;
  }
  try {
    await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' });
    registration = await navigator.serviceWorker.ready;
    ({ publicKey } = await api('GET'));
    subscription = Notification.permission === 'granted' ? await registration.pushManager.getSubscription() : null;
    if (subscription && publicKey && matchesServerKey(subscription)) {
      await api('POST', subscription.toJSON());
      enrolled = true;
    }
    render(!publicKey ? 'Сервис уведомлений пока недоступен.' : Notification.permission === 'denied'
      ? 'Разрешите уведомления в настройках устройства для этого кабинета.' : enrolled ? 'Уведомления включены на этом устройстве.' : '');
  } catch {
    render('Не удалось подключиться к сервису уведомлений. Проверьте сеть и обновите кабинет.');
  }
}
button.addEventListener('click', async () => {
  button.disabled = true;
  try {
    if (enrolled && subscription) {
      await api('DELETE', { endpoint: subscription.endpoint });
      enrolled = false;
      await subscription.unsubscribe();
      subscription = null;
      render('Уведомления отключены.');
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      render(permission === 'denied' ? 'Разрешите уведомления в настройках устройства для этого кабинета.' : 'Разрешение на уведомления не получено.');
      return;
    }
    subscription = await registration.pushManager.getSubscription();
    if (subscription && !matchesServerKey(subscription)) {
      await subscription.unsubscribe();
      subscription = null;
    }
    subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: applicationKey(publicKey) });
    await api('POST', subscription.toJSON());
    enrolled = true;
    render('Уведомления включены на этом устройстве.');
  } catch {
    render('Не удалось изменить настройку уведомлений. Проверьте связь и повторите.');
  }
});
