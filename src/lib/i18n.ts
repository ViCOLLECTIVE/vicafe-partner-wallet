import { de, en, type MsgKey } from './messages';
import { config } from './config';

export type Locale = 'de' | 'en';
const STORE_KEY = 'vv-lang';
const dicts: Record<Locale, Record<MsgKey, string>> = { de, en };
const listeners: Array<() => void> = [];

/** Deutsch ist Standard. Englisch nur, wenn der Browser (nach Deutsch) Englisch bevorzugt. */
export function detectLocale(langs: readonly string[], stored?: string | null): Locale {
  if (stored === 'de' || stored === 'en') return stored;
  for (const l of langs) {
    const p = l.toLowerCase().slice(0, 2);
    if (p === 'de') return 'de';
    if (p === 'en') return 'en';
  }
  return 'de';
}

function readStored(): string | null {
  try { return localStorage.getItem(STORE_KEY); } catch { return null; }
}

let locale: Locale = detectLocale(navigator.languages?.length ? navigator.languages : [navigator.language], readStored());

export const getLocale = (): Locale => locale;

export function t(key: MsgKey, vars?: Record<string, string | number>): string {
  let s = dicts[locale][key] ?? de[key] ?? key;
  const all = { partner: config.partnerName, domain: config.defaultDomain, prefix: config.memberPrefix, ...vars };
  for (const [k, v] of Object.entries(all)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

/** Wendet data-i18n (Text) und data-i18n-attr="attr:key;attr2:key2" auf den DOM an. */
export function applyI18n(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n as MsgKey, parseVars(el));
  });
  root.querySelectorAll<HTMLElement>('[data-i18n-attr]').forEach((el) => {
    for (const pair of (el.dataset.i18nAttr ?? '').split(';')) {
      const [attr, key] = pair.split(':');
      if (attr && key) el.setAttribute(attr.trim(), t(key.trim() as MsgKey, parseVars(el)));
    }
  });
  document.documentElement.lang = locale;
  const tk = document.documentElement.dataset.titleKey as MsgKey | undefined;
  if (tk) document.title = t(tk);
}

function parseVars(el: HTMLElement): Record<string, string> | undefined {
  const raw = el.dataset.i18nVars;
  if (!raw) return undefined;
  const out: Record<string, string> = {};
  for (const p of raw.split(';')) {
    const [k, ...v] = p.split('=');
    if (k) out[k] = v.join('=');
  }
  return out;
}

export function setLocale(l: Locale): void {
  locale = l;
  try { localStorage.setItem(STORE_KEY, l); } catch { /* privater Modus */ }
  applyI18n();
  listeners.forEach((fn) => fn());
}

export function onLocaleChange(fn: () => void): void {
  listeners.push(fn);
}
