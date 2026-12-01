export type ContactMethod = 'phone' | 'telegram' | 'email' | 'max';

export function normalizePhone(value: string): string {
  const contact = value.trim();
  if (!/^\+?[\d ()-]+$/.test(contact)) return contact;
  const digits = contact.replace(/\D/g, '');
  if (!contact.startsWith('+') && /^\d{10}$/.test(digits)) return '+7' + digits;
  if (/^[78]\d{10}$/.test(digits) && (!contact.startsWith('+') || digits.startsWith('7'))) return '+7' + digits.slice(1);
  return contact.startsWith('+') ? '+' + digits : contact;
}

export function orderContact(value: string): { method: 'phone' | 'email'; contact: string } {
  return value.includes('@')
    ? { method: 'email', contact: value.trim() }
    : { method: 'phone', contact: normalizePhone(value) };
}

const phone = (value: string) => {
  const contact = normalizePhone(value);
  return /^\+7\d{10}$/.test(contact) || /^\+(?!7)[1-9]\d{7,14}$/.test(contact);
};

export function validateContact(method: string, value: string): boolean {
  const contact = value.trim();
  if (contact.length > 254) return false;
  switch (method) {
    case 'phone': return phone(contact);
    case 'telegram': return phone(contact) || /^(?:@|(?:https:\/\/)?t\.me\/)[a-z][a-z0-9_]{2,30}[a-z0-9]$/i.test(contact);
    case 'email': return /^[^\s@<>(),;:"\\\[\]]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(contact);
    case 'max': return phone(contact) || /^(?:https:\/\/)?max\.ru\/u\/[a-z0-9_-]+\/?$/i.test(contact);
    default: return false;
  }
}
