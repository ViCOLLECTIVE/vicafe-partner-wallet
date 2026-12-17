/** Reine Funktionen. Der Server prüft alles nochmals eigenständig. */
const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/;

export const normalizeEmail = (s: string): string => s.trim().toLowerCase();
export const isEmail = (s: string): boolean => s.length <= 254 && EMAIL_RE.test(normalizeEmail(s));
export const emailDomain = (s: string): string => normalizeEmail(s).split('@')[1] ?? '';

export function isAllowedDomain(email: string, allowed: readonly string[]): boolean {
  const d = emailDomain(email);
  return allowed.includes(d);
}

/** «vorname.nachname» ohne @, geeignet für den @Domain-Chip. */
export function looksLikeLocalPart(s: string): boolean {
  const v = s.trim();
  return v.length >= 2 && !v.includes('@') && /^[a-z0-9._-]+$/i.test(v);
}

export function isValidName(s: string): boolean {
  const v = s.trim();
  return v.length > 0 && v.length <= 60 && /\p{L}/u.test(v) && !/[\u0000-\u001f<>]/.test(v);
}

export type FieldKey = 'first' | 'last' | 'email' | 'private';
export type FieldErrorKey =
  | 'err.first' | 'err.last' | 'err.email.empty' | 'err.email.format'
  | 'err.email.domain' | 'err.private.format' | 'err.private.same';

export interface FormValues { first: string; last: string; email: string; private: string }

export function validateField(
  key: FieldKey, v: FormValues, allowed: readonly string[],
): FieldErrorKey | null {
  switch (key) {
    case 'first': return isValidName(v.first) ? null : 'err.first';
    case 'last': return isValidName(v.last) ? null : 'err.last';
    case 'email': {
      const e = v.email.trim();
      if (!e) return 'err.email.empty';
      if (!isEmail(e)) return 'err.email.format';
      if (!isAllowedDomain(e, allowed)) return 'err.email.domain';
      return null;
    }
    case 'private': {
      const p = v.private.trim();
      if (!p) return null;
      if (!isEmail(p)) return 'err.private.format';
      if (isAllowedDomain(p, allowed)) return 'err.private.same';
      return null;
    }
  }
}
