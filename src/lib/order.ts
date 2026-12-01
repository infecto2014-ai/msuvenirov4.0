import { flyerRunError, type EstimateItem } from './estimate';
import { savedCard } from './estimate-count';
import { legalVersion } from '../data/legal-version.mjs';
import { validateContact, type ContactMethod } from './order-contact';
import { trackGoal } from './analytics';
export { ACCEPT, IMAGE_ACCEPT, MAX_FILES, validateFiles } from './order-files';
export type { ContactMethod } from './order-contact';

export const orderIntakeEnabled = import.meta.env.PUBLIC_ORDER_INTAKE_ENABLED === 'true';

export interface OrderPayload {
  contactMethod: ContactMethod;
  contact: string;
  comment?: string;
  corporate?: { direction: string; quantity: string; date: string };
  items: EstimateItem[];
  files: File[];
  /** honeypot value — must stay empty */
  website: string;
  consent: boolean;
  compact: boolean;
}

export const phoneDigits = (s: string) => s.replace(/\D/g, '');

export async function sendOrder(p: OrderPayload): Promise<{ ok: true } | { ok: false; message: string }> {
  if (import.meta.env.PUBLIC_ORDER_INTAKE_ENABLED !== 'true') {
    return { ok: false, message: 'Онлайн-заявки пока недоступны. Позвоните нам.' };
  }
  if (!p.consent) return { ok: false, message: 'Подтвердите согласие на обработку персональных данных.' };
  if (p.items.some(item => savedCard(item) === 'retired')) {
    return { ok: false, message: 'Откройте смету заново. Сохранённый вариант визиток снят с заказа.' };
  }
  const invalidRun = p.items.map(flyerRunError).find(Boolean);
  if (invalidRun) return { ok: false, message: invalidRun };
  if (!validateContact(p.contactMethod, p.contact)) {
    return { ok: false, message: 'Проверьте контакт для связи.' };
  }
  const comment = p.corporate ? [
    'Запрос КП для компании',
    p.corporate.direction.trim() && `Направление: ${p.corporate.direction.trim().slice(0, 80)}`,
    p.corporate.quantity.trim() && `Тираж: ${p.corporate.quantity.trim().slice(0, 40)}`,
    p.corporate.date && `Дата готовности: ${p.corporate.date}`,
    p.comment?.trim().slice(0, 2000),
  ].filter(Boolean).join('\n').slice(0, 2200) : p.comment?.trim();
  if (!comment && !p.files.length && !p.items.length) {
    return { ok: false, message: 'Опишите задачу, прикрепите файл или добавьте смету.' };
  }

  const fd = new FormData();
  fd.append('contact_method', p.contactMethod);
  fd.append('contact', p.contact.trim());
  fd.append('kind', p.compact ? 'compact' : 'estimate');
  if (comment) fd.append('comment', comment);
  if (p.items.length) {
    const estimate = JSON.stringify(
        p.items.map((i) => ({
          title: i.title.slice(0, 120),
          details: [i.note, `${i.from ? 'от, ' : ''}${i.details}`].filter(Boolean).join(' · ').slice(0, 300),
          qty: i.qty,
          unitPrice: i.note ? 0 : i.unitPrice,
          total: i.note ? 0 : i.total,
          ...(i.note ? { individual: true } : {}),
          ...(i.design ? { prints: i.design.placements.map(p => ({
            side: p.sideTitle, area: p.areaTitle, x: p.x, y: p.y, w: p.w, h: p.h, zoneW: p.zoneW, zoneH: p.zoneH,
            dpi: p.dpi, file: p.fileName, applications: p.applications?.map(a => ({
              id: a.id, name: a.name?.replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, 80) || undefined,
              x: a.x, y: a.y, w: a.w, h: a.h,
            })), objects: p.objects.map(o => ({
              label: (o.label || 'Объект').replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, 80), x: o.x, y: o.y, w: o.w, h: o.h,
              rotation: o.rotation, group: o.group || undefined, placement: o.placement,
            })),
          })) } : {}),
        })),
    );
    if (estimate.length > 64 * 1024) {
      return { ok: false, message: 'Для одной заявки слишком много данных о нанесениях. Скачайте проекты и разделите смету или обсудите макеты с мастерской.' };
    }
    fd.append('estimate', estimate);
  }
  fd.append('website', p.website);
  fd.append('consent', 'yes');
  fd.append('consent_version', legalVersion);
  p.files.forEach((f) => fd.append('files', f, f.name));

  try {
    const res = await fetch('/api/orders', {
      method: 'POST',
      credentials: 'omit',
      redirect: 'error',
      body: fd,
    });
    const data = (await res.json().catch(() => ({}))) as { success?: boolean; error?: string };
    if (res.ok && data.success === true) {
      trackGoal('order_success');
      return { ok: true };
    }
    return { ok: false, message: data.error || 'Не удалось отправить заявку. Позвоните нам.' };
  } catch {
    return { ok: false, message: 'Нет связи с сервером. Проверьте интернет или позвоните нам.' };
  }
}
