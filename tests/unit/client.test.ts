import { describe, it, expect } from 'vitest';
import { validateField, isEmail, isAllowedDomain, looksLikeLocalPart, isValidName } from '../../src/lib/validate';
import { detectLocale } from '../../src/lib/i18n';
import { detectPlatform, detectInApp } from '../../src/lib/platform';
import { formatDate } from '../../src/lib/format';
import { de, en } from '../../src/lib/messages';

const allowed = ['partner.example'];
const base = { first: 'Anna', last: 'Muster', email: 'anna.muster@partner.example', private: '' };

describe('Validierung (Client)', () => {
  it('Namen: Buchstaben nötig, keine Steuerzeichen oder spitzen Klammern', () => {
    expect(isValidName('Anna')).toBe(true);
    expect(isValidName('Jean-Pierre')).toBe(true);
    expect(isValidName('Ørjan Åberg')).toBe(true);
    expect(isValidName('   ')).toBe(false);
    expect(isValidName('1234')).toBe(false);
    expect(isValidName('<b>x</b>')).toBe(false);
    expect(isValidName('a'.repeat(61))).toBe(false);
  });
  it('E-Mail: Format und Domain', () => {
    expect(isEmail('Anna.Muster@Partner.Example')).toBe(true);
    expect(isEmail('anna@')).toBe(false);
    expect(isEmail('anna muster@partner.example')).toBe(false);
    expect(isAllowedDomain(' Anna@Partner.Example ', allowed)).toBe(true);
    expect(isAllowedDomain('anna@evil-partner.example', allowed)).toBe(false);
    expect(isAllowedDomain('anna@partner.example.evil.com', allowed)).toBe(false);
    expect(isAllowedDomain('anna@sub.partner.example', allowed)).toBe(false);
  });
  it('Chip-Erkennung nur für Vorname.Nachname ohne @', () => {
    expect(looksLikeLocalPart('anna.muster')).toBe(true);
    expect(looksLikeLocalPart('a')).toBe(false);
    expect(looksLikeLocalPart('anna@partner.example')).toBe(false);
  });
  it('validateField liefert die richtigen Meldungsschlüssel', () => {
    expect(validateField('first', { ...base, first: '' }, allowed)).toBe('err.first');
    expect(validateField('last', { ...base, last: '' }, allowed)).toBe('err.last');
    expect(validateField('email', { ...base, email: '' }, allowed)).toBe('err.email.empty');
    expect(validateField('email', { ...base, email: 'x' }, allowed)).toBe('err.email.format');
    expect(validateField('email', { ...base, email: 'a@gmail.com' }, allowed)).toBe('err.email.domain');
    expect(validateField('email', base, allowed)).toBeNull();
    expect(validateField('private', base, allowed)).toBeNull();
    expect(validateField('private', { ...base, private: 'kaputt' }, allowed)).toBe('err.private.format');
    expect(validateField('private', { ...base, private: 'x@partner.example' }, allowed)).toBe('err.private.same');
    expect(validateField('private', { ...base, private: 'x@gmail.com' }, allowed)).toBeNull();
  });
});

describe('Sprache', () => {
  it('Deutsch ist Standard, Englisch nur wenn bevorzugt, gespeicherte Wahl gewinnt', () => {
    expect(detectLocale(['de-CH', 'en'])).toBe('de');
    expect(detectLocale(['en-GB', 'de'])).toBe('en');
    expect(detectLocale(['fr-CH', 'it'])).toBe('de');
    expect(detectLocale([])).toBe('de');
    expect(detectLocale(['de-CH'], 'en')).toBe('en');
    expect(detectLocale(['en-US'], 'kaputt')).toBe('en');
  });
  it('DE und EN haben exakt dieselben Schlüssel und keine leeren Texte', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(de).sort());
    for (const d of [de, en]) for (const [k, v] of Object.entries(d)) expect(String(v).trim(), k).not.toBe('');
  });
  it('Kein «Lücke» in Texten', () => {
    for (const d of [de, en]) for (const v of Object.values(d)) expect(String(v)).not.toMatch(/Lücke/i);
  });
});

describe('Plattform', () => {
  it('iOS, Android, iPadOS-als-Mac, Desktop', () => {
    expect(detectPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 5)).toBe('ios');
    expect(detectPlatform('Mozilla/5.0 (Linux; Android 14; Pixel 7)', 5)).toBe('android');
    expect(detectPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe('ios');
    expect(detectPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe('desktop');
    expect(detectPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0)).toBe('desktop');
  });
  it('In-App-Browser erkennen, normale Browser nicht', () => {
    expect(detectInApp('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148 Instagram 300.0')).toBe(true);
    expect(detectInApp('Mozilla/5.0 (Linux; Android 14; Pixel 7; wv) AppleWebKit/537.36 Chrome/120')).toBe(true);
    expect(detectInApp('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1')).toBe(false);
    expect(detectInApp('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 CriOS/120 Mobile/15E148 Safari/604.1')).toBe(false);
    expect(detectInApp('Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537.36')).toBe(false);
  });
});

describe('Datum', () => {
  it('Ablaufdatum in Zürcher Zeit, kurz vor Mitternacht bleibt am selben Tag', () => {
    expect(formatDate('2027-03-31T23:59:00+02:00', 'de')).toBe('31.03.2027');
    expect(formatDate('2027-03-31T23:59:00+02:00', 'en')).toMatch(/31 Mar(ch)? 2027/);
    expect(formatDate('kaputt', 'de')).toBe('');
  });
});
