import type { EstimateItem } from './estimate';
import { legalVersion } from '../data/legal-version.mjs';
import { validateContact, type ContactMethod } from './order-contact';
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
    fd.append(
      'estimate',
      JSON.stringify(
        p.items.map((i) => ({
          title: i.title.slice(0, 120),
          details: [i.note, `${i.from ? 'от, ' : ''}${i.details}`].filter(Boolean).join(' · ').slice(0, 300),
          qty: i.qty,
          unitPrice: i.note ? 0 : i.unitPrice,
          total: i.note ? 0 : i.total,
        })),
      ),
    );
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
    if (res.ok && data.success) return { ok: true };
    return { ok: false, message: data.error || 'Не удалось отправить заявку. Позвоните нам.' };
  } catch {
    return { ok: false, message: 'Нет связи с сервером. Проверьте интернет или позвоните нам.' };
  }
}
