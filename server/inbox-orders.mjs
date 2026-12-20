import { pipeline } from 'node:stream/promises';
import { respond } from './chat.mjs';

export function connectOrders(env, push) {
  const key = env.ORDER_BRIDGE_KEY;
  const port = env.ORDER_BRIDGE_PORT ?? '4310';
  const enabled = /^[0-9a-f]{64}$/.test(key) && /^\d{1,5}$/.test(port) && Number(port) <= 65535;
  const base = 'http://127.0.0.1:' + port + '/internal/orders';
  const read = (suffix, signal) => fetch(base + suffix, {
    headers: { authorization: 'Bearer ' + key }, redirect: 'error', signal,
  });

  // Poll independently of the browser so an installed, closed app still receives Web Push.
  let checking = false, closed = false;
  async function check() {
    if (checking || closed) return;
    checking = true;
    try {
      const result = await read('/recent', AbortSignal.timeout(5000));
      if (!result.ok) throw new Error();
      const { events } = await result.json();
      if (!closed) push.orders(events);
    } catch { /* Retry on the next tick without logging order data. */ }
    finally { checking = false; }
  }
  let timer;
  if (enabled && push.orders) {
    timer = setInterval(check, 8000);
    timer.unref();
    void check();
  }

  async function handle(request, response) {
    const fail = status => respond(response, status, { ok: false });
    if (request.method !== 'GET') return fail(405);
    const suffix = request.url.slice('/operator/api/orders'.length);
    if (!/^(?:\/[0-9a-f-]{36}(?:\/files\/(?:[1-9]|10))?|\?version=[a-f0-9]{64})?$/.test(suffix)) return fail(404);
    if (!enabled) return fail(503);
    const controller = new AbortController();
    response.once('close', () => controller.abort());
    try {
      const result = await read(suffix, AbortSignal.any([controller.signal, AbortSignal.timeout(120000)]));
      if (!result.ok) {
        await result.body?.cancel();
        return fail(result.status === 404 ? 404 : 503);
      }
      response.setHeader('Cache-Control', 'private, no-store');
      response.setHeader('X-Content-Type-Options', 'nosniff');
      response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
      response.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      response.setHeader('X-Accel-Buffering', 'no');
      for (const header of ['content-type', 'content-length', 'content-disposition']) {
        if (result.headers.has(header)) response.setHeader(header, result.headers.get(header));
      }
      await pipeline(result.body, response);
    } catch {
      if (!response.headersSent && !response.destroyed) fail(503);
      else response.destroy();
    }
  }
  return { handle, close() { closed = true; clearInterval(timer); } };
}
