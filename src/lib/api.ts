import { config } from './config';
import type { Locale } from './i18n';
import type { Platform } from './platform';

/**
 * JSON-API (Google Apps Script Web-App). Alle Aufrufe sind einfache Requests:
 * POST mit Content-Type text/plain, damit der Browser keinen Preflight sendet.
 * Fachliche Fehler kommen mit HTTP 200 und {ok:false,error}, weil Apps Script keine Statuscodes setzt.
 */
export type ErrorCode =
  | 'validation' | 'domain_not_allowed' | 'rate_limited'
  | 'token_invalid' | 'token_expired' | 'token_used'
  | 'provider' | 'server' | 'network' | 'timeout';

export interface Failure { ok: false; error: ErrorCode; fields?: Record<string, string> }
export type Result<T> = ({ ok: true } & T) | Failure;

export interface RegisterInput {
  first_name: string; last_name: string; email_work: string; email_private: string;
  newsletter: boolean; locale: Locale; website: string; elapsed_ms: number;
  privacy_version: string; consent_text_version: string;
}
export interface PassInfo {
  status: 'pass_created' | 'installed';
  member: { first_name: string; last_name: string; member_id: string };
  expires_at: string;
  links: { apple: string; google: string };
  handoff: string;
}

const TIMEOUT_MS = 20000;

async function call<T>(action: string, payload: Record<string, unknown>, keepalive = false): Promise<Result<T>> {
  if (!config.apiUrl) return { ok: false, error: 'server' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(config.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, ...payload }),
      signal: ctrl.signal,
      redirect: 'follow',
      keepalive,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    const json = (await res.json()) as Result<T>;
    return json && typeof json === 'object' && 'ok' in json ? json : { ok: false, error: 'server' };
  } catch (e) {
    return { ok: false, error: (e as Error).name === 'AbortError' ? 'timeout' : 'network' };
  } finally {
    clearTimeout(timer);
  }
}

export const register = (i: RegisterInput) => call<Record<string, never>>('register', { ...i });
export const resend = (by: { email_work: string } | { token: string }) =>
  call<Record<string, never>>('resend', by);
export const confirm = (token: string, platform: Platform) => call<PassInfo>('confirm', { token, platform });
export const pass = (handoff: string, platform: Platform) => call<PassInfo>('pass', { handoff, platform });
export const markInstalled = (handoff: string) => call<Record<string, never>>('installed', { handoff }, true);

/** Weckt das Script auf (Kaltstart 1 bis 2 s). Ohne Personendaten, ohne Antwortauswertung. */
export function warmUp(): void {
  if (!config.apiUrl) return;
  const run = () => { fetch(`${config.apiUrl}?a=ping`, { credentials: 'omit', referrerPolicy: 'no-referrer' }).catch(() => undefined); };
  if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 2000 });
  else setTimeout(run, 500);
}
