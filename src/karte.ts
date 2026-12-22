import { boot } from './lib/common';
import { config } from './lib/config';
import { $, mailLink, setBusy, isBusy, showView } from './lib/dom';
import { formatDate } from './lib/format';
import { applyI18n, getLocale, onLocaleChange, t } from './lib/i18n';
import type { MsgKey } from './lib/messages';
import * as api from './lib/api';
import { detectInApp, detectPlatform } from './lib/platform';
import { locationItem, locations, relabelLocations } from './lib/locations';

boot();
api.warmUp();

const VIEWS = ['view-loading', 'view-iab', 'view-error', 'view-ready'] as const;
const platform = detectPlatform();
const params = new URLSearchParams(location.search);
const token = params.get('t');
const handoff = params.get('h');
let current: api.PassInfo | null = null;
let errorState: { title: MsgKey; body: MsgKey | null; primary: MsgKey; action: 'resend' | 'retry' | 'start' } | null = null;
let resendId = '';

/* ---------- Ablauf ---------- */
async function run(): Promise<void> {
  showView('view-loading', [...VIEWS], false);
  const id = token ?? handoff;
  if (!id) return showError('invalid');
  resendId = id;
  const res = token ? await api.confirm(token, platform) : await api.pass(handoff as string, platform);
  if (res.ok) {
    if (token) history.replaceState(null, '', `${location.pathname}?h=${encodeURIComponent(res.handoff)}`);
    current = res;
    resendId = res.handoff;
    return renderReady();
  }
  switch (res.error) {
    case 'token_expired': return showError('expired');
    case 'token_used': return showError('used');
    case 'network': case 'timeout': return showError('network');
    case 'rate_limited': case 'provider': case 'server': return showError('network');
    default: return showError('invalid');
  }
}

if (token && detectInApp()) showInApp(); else void run();

/* ---------- In-App-Browser ---------- */
function showInApp(focus = true): void {
  const isIos = platform === 'ios';
  const body = $('iab-body');
  const open = $<HTMLAnchorElement>('iab-open');
  const url = new URL(location.href);
  body.textContent = t(isIos ? 'iab.body.ios' : 'iab.body.android');
  if (platform === 'desktop') open.hidden = true;
  else {
    open.hidden = false;
    open.textContent = t(isIos ? 'iab.open.ios' : 'iab.open.android');
    open.href = isIos
      ? `x-safari-${url.protocol.replace(':', '')}://${url.host}${url.pathname}${url.search}`
      : `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=${url.protocol.replace(':', '')};package=com.android.chrome;end`;
  }
  $('iab-copy').onclick = async () => {
    try { await navigator.clipboard.writeText(location.href); $('iab-status').textContent = t('iab.copied'); }
    catch { window.prompt(t('iab.copy'), location.href); }
  };
  $('iab-continue').onclick = () => void run();
  showView('view-iab', [...VIEWS], focus);
}

/* ---------- Fehleransichten ---------- */
function showError(kind: 'expired' | 'used' | 'invalid' | 'network'): void {
  errorState = {
    expired: { title: 'link.expired.title', body: 'link.expired.body', primary: 'link.new', action: 'resend' },
    used: { title: 'link.used.title', body: 'link.used.body', primary: 'link.new', action: 'resend' },
    invalid: { title: 'link.invalid.title', body: 'link.invalid.body', primary: 'link.start', action: 'start' },
    network: { title: 'karte.err.network', body: null, primary: 'link.retry', action: 'retry' },
  }[kind] as NonNullable<typeof errorState>;
  renderError();
  showView('view-error', [...VIEWS]);
}
function renderError(): void {
  if (!errorState) return;
  $('h-error').textContent = t(errorState.title);
  const body = $('error-body');
  body.hidden = !errorState.body;
  body.textContent = errorState.body ? t(errorState.body) : '';
  const primary = $<HTMLButtonElement>('error-primary');
  primary.querySelector('.btn__label')!.textContent = t(errorState.primary);
  $('error-secondary').hidden = errorState.action === 'start';
  $('error-secondary').textContent = t('link.start');
}
$('error-primary').addEventListener('click', async () => {
  const btn = $<HTMLButtonElement>('error-primary');
  if (!errorState || isBusy(btn)) return;
  if (errorState.action === 'start') { location.href = '../'; return; }
  if (errorState.action === 'retry') { void run(); return; }
  setBusy(btn, true);
  const status = $('error-status');
  status.textContent = '';
  const res = await api.resend({ token: resendId });
  setBusy(btn, false);
  if (res.ok) { status.textContent = t('link.new.sent'); btn.hidden = true; return; }
  if (res.error === 'rate_limited') status.replaceChildren(t('err.rate'), ' ', mailLink(config.contactEmail));
  else status.textContent = res.error === 'network' || res.error === 'timeout' ? t('err.network') : t('err.generic');
});

/* ---------- Erfolg ---------- */
function renderReady(focus = true): void {
  const c = current;
  if (!c) return;
  const installed = c.status === 'installed';
  const name = `${c.member.first_name} ${c.member.last_name}`;
  $('pass-name').textContent = name;
  $('pass-number').textContent = c.member.member_id;
  $('pass-valid').textContent = formatDate(c.expires_at, getLocale());
  $('pass-card').setAttribute('aria-label', `${t('card.preview')}: ${name}, ${c.member.member_id}, ${t('karte.valid', { date: formatDate(c.expires_at, getLocale()) })}`);
  $('h-ready').textContent = t(installed ? 'karte.installed.title' : 'karte.title');
  $('ready-sub').textContent = t(installed ? 'karte.installed.sub' : 'karte.sub');
  const from = new Date(`${config.passValidFrom}T00:00:00+01:00`);
  $('valid-note').textContent = new Date() < from ? t('karte.validfrom', { date: formatDate(from.toISOString(), getLocale()) }) : '';
  $('valid-note').hidden = !$('valid-note').textContent;

  const readd = $<HTMLButtonElement>('readd');
  const mobile = $('install-mobile');
  const desktop = $('install-desktop');
  const showInstall = () => {
    readd.hidden = true;
    $('installed-note').hidden = true;
    if (platform === 'desktop') { desktop.hidden = false; void renderQr(c.handoff); }
    else {
      mobile.hidden = false;
      const apple = $<HTMLAnchorElement>('badge-apple');
      const google = $<HTMLAnchorElement>('badge-google');
      const which = platform === 'ios' ? apple : google;
      which.hidden = false;
      which.href = platform === 'ios' ? c.links.apple : c.links.google;
      which.onclick = () => { void api.markInstalled(c.handoff); };
      renderBadges();
    }
  };
  if (installed) {
    $('installed-note').hidden = true; // Text steht bereits im Untertitel
    readd.hidden = false;
    readd.onclick = () => { showInstall(); };
  } else showInstall();

  const list = $('loc-list');
  if (!list.childElementCount) for (const l of locations) list.append(locationItem(l));
  $('loc-count').textContent = `(${locations.length})`;
  $<HTMLDetailsElement>('loc-details').open = matchMedia('(min-width: 900px)').matches;
  showView('view-ready', [...VIEWS], focus);
}

function renderBadges(): void {
  const base = import.meta.env.BASE_URL;
  const l = getLocale();
  for (const [id, k, key] of [['badge-apple', 'apple', 'karte.add.apple'], ['badge-google', 'google', 'karte.add.google']] as const) {
    const a = $<HTMLAnchorElement>(id);
    const img = a.querySelector('img')!;
    img.src = `${base}badges/${k}-wallet-${l}.${k === 'apple' ? 'svg' : 'png'}`;
    a.setAttribute('aria-label', t(key));
  }
}

async function renderQr(h: string): Promise<void> {
  const { qrSvg } = await import('./lib/qr');
  const url = `${location.origin}${location.pathname}?h=${encodeURIComponent(h)}`;
  const box = $('qr');
  box.replaceChildren(qrSvg(url));
  box.setAttribute('aria-label', t('karte.desktop.qr'));
}

onLocaleChange(() => {
  if (!$('view-ready').hidden) { renderReady(false); relabelLocations($('loc-list')); }
  if (!$('view-error').hidden) renderError();
  if (!$('view-iab').hidden) showInApp(false);
});

applyI18n();
