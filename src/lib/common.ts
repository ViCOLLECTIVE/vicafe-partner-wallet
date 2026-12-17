import '../styles/main.css';
import { applyI18n, getLocale, setLocale } from './i18n';

/** Gemeinsamer Start jeder Seite: Texte, Sprachumschalter. */
export function boot(): void {
  applyI18n();
  const btn = document.getElementById('lang');
  btn?.addEventListener('click', () => setLocale(getLocale() === 'de' ? 'en' : 'de'));
}
