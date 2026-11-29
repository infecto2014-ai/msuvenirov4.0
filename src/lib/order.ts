import type { EstimateItem } from './estimate';
import { legalVersion } from '../data/legal-version.mjs';
export { ACCEPT, IMAGE_ACCEPT, MAX_FILES, validateFiles } from './order-files';

export const orderIntakeEnabled = import.meta.env.PUBLIC_ORDER_INTAKE_ENABLED === 'true';

export type ContactMethod = 'phone' | 'telegram' | 'max' | 'whatsapp' | 'vk';

export interface OrderPayload {
  name: string;
  phone: string;
  contactMethod: ContactMethod;
  email?: string;
  comment?: string;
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

  const fd = new FormData();
  fd.append('name', p.name.trim());
  fd.append('phone', p.phone.trim());
  fd.append('kind', p.compact ? 'compact' : 'estimate');
  if (!p.compact) fd.append('contact_method', p.contactMethod);
  if (!p.compact && p.email?.trim()) fd.append('email', p.email.trim());
  if (p.comment?.trim()) fd.append('comment', p.comment.trim());
  if (!p.compact && p.items.length) {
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
