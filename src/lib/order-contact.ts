export type ContactMethod = 'phone' | 'telegram' | 'email' | 'max';

const phone = (value: string) => {
  if (!/^\+?[\d ()-]+$/.test(value)) return false;
  const digits = value.replace(/\D/g, '');
  return /^[78]\d{10}$/.test(digits) || (value.startsWith('+') && /^[1-9]\d{7,14}$/.test(digits));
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
