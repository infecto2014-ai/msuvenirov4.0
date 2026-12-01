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

const phoneInput = (value: string) => /^\+?[\d ()-]*$/.test(value.trim());

export function formatPhone(value: string): string {
  if (!phoneInput(value)) return value;
  const text = value.trim();
  const digits = text.replace(/\D/g, '');
  if (text.startsWith('+') && !text.startsWith('+7')) return value;
  const prefix = text.startsWith('+7') ? '+7' : digits.length === 11 && /^[78]/.test(digits) ? digits[0] : '';
  const local = prefix ? digits.slice(1) : digits;
  if (local.length > 10) return value;
  return [prefix, local.slice(0, 3), local.slice(3, 6), local.slice(6, 8), local.slice(8, 10)].filter(Boolean).join(' ');
}

export function editContactInput(value: string, previous: string, caret: number, inputType: string) {
  if (!phoneInput(value)) {
    // Drop only the phone mask's spaces when typing a numeric email address.
    if (inputType === 'insertText' && phoneInput(previous) && previous.includes(' ')) {
      const before = value.slice(0, caret).replace(/ /g, '');
      return { value: value.replace(/ /g, ''), caret: before.length };
    }
    return { value, caret };
  }
  if (value.length < previous.length && value.includes('+') === previous.includes('+') &&
      value.replace(/\D/g, '').length === previous.replace(/\D/g, '').length) {
    const index = inputType === 'deleteContentBackward' ? caret - 1 : inputType === 'deleteContentForward' ? caret : -1;
    if (index >= 0 && /\d/.test(value[index] ?? '')) {
      value = value.slice(0, index) + value.slice(index + 1);
      if (index < caret) caret--;
    }
  }
  const formatted = formatPhone(value);
  if (formatted === value) return { value, caret };
  const significant = value.slice(0, caret).replace(/[^+\d]/g, '').length;
  let position = 0, count = 0;
  while (position < formatted.length && count < significant) {
    if (/[+\d]/.test(formatted[position])) count++;
    position++;
  }
  return { value: formatted, caret: position };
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
