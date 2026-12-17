import type { Locale } from './i18n';

/** 30.06.2027 (de) bzw. 30 Jun 2027 (en), immer in Zürcher Zeit. */
export function formatDate(iso: string, locale: Locale): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const opts: Intl.DateTimeFormatOptions = locale === 'de'
    ? { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Zurich' }
    : { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Zurich' };
  return new Intl.DateTimeFormat(locale === 'de' ? 'de-CH' : 'en-GB', opts).format(d);
}
