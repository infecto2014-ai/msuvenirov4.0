// Importing the same module shares its download and executes it only once.
// A new URL is needed to retry a failed module in this document.
const entry = document.getElementById('entry-status');
const reload = document.getElementById('reload');
let attempt = 0;
let loading = false;
let timer;

async function start() {
  if (loading || reload.hidden) return;
  clearTimeout(timer);
  loading = true;
  const slow = setTimeout(() => {
    entry.textContent = 'Интерфейс загружается дольше обычного.';
  }, 5000);
  try {
    await import(attempt ? './app.js?retry=' + attempt : './app.js');
    window.removeEventListener('online', start);
  } catch {
    loading = false;
    entry.textContent = navigator.onLine
      ? 'Не удалось загрузить кабинет. Пробуем ещё раз…'
      : 'Нет сети. Откроем кабинет при подключении.';
    attempt++;
    timer = setTimeout(start, Math.min(15000, 1500 * 2 ** (attempt - 1)));
  } finally {
    clearTimeout(slow);
  }
}

if (!reload.hidden) {
  window.addEventListener('online', start);
  void start();
}
