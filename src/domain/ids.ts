const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** 12 random characters. The narrow alphabet also makes ids safe as object keys and selectors. */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

export const isId = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-z0-9]{4,24}$/.test(value);
