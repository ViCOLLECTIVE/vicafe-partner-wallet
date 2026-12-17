import { boot } from './lib/common';
import { config } from './lib/config';
import { $, isBusy, mailLink, setBusy, showView } from './lib/dom';
import { formatDate } from './lib/format';
import { applyI18n, getLocale, onLocaleChange, t } from './lib/i18n';
import type { MsgKey } from './lib/messages';
import * as api from './lib/api';
import { normalizeEmail, looksLikeLocalPart, validateField, type FieldKey, type FieldErrorKey } from './lib/validate';

boot();
api.warmUp();

const VIEWS = ['view-form', 'view-sent'] as const;
const KEYS: FieldKey[] = ['first', 'last', 'email', 'private'];
const MIN_FILL_MS = 2000; // gilt auch serverseitig; der Client wartet bei Bedarf unauffällig

const form = $<HTMLFormElement>('form');
const inputs: Record<FieldKey, HTMLInputElement> = {
  first: $('first'), last: $('last'), email: $('email'), private: $('private'),
};
const submit = $<HTMLButtonElement>('submit');
const formError = $('form-error');
const chip = $<HTMLButtonElement>('chip');
const startedAt = Date.now();
const errors: Partial<Record<FieldKey, FieldErrorKey>> = {};
let sentEmail = '';

const values = () => ({
  first: inputs.first.value, last: inputs.last.value, email: inputs.email.value, private: inputs.private.value,
});
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---------- Fehleranzeige, gebunden ans Feld ---------- */
function renderFieldError(k: FieldKey): void {
  const p = $(`${k}-err`);
  const key = errors[k];
  p.replaceChildren();
  const input = inputs[k];
  if (!key) {
    input.removeAttribute('aria-invalid');
    input.closest('.field')?.classList.remove('has-error');
    return;
  }
  input.setAttribute('aria-invalid', 'true');
  input.closest('.field')?.classList.add('has-error');
  p.append(t(key as MsgKey));
  if (key === 'err.email.domain') {
    const span = document.createElement('span');
    span.className = 'field-error__help';
    span.append(`${t('err.email.domain.help')} `, mailLink(config.contactEmail));
    p.append(span);
  }
}
function setFieldError(k: FieldKey, key: FieldErrorKey | null): void {
  if (key) errors[k] = key; else delete errors[k];
  renderFieldError(k);
}
function validate(k: FieldKey): FieldErrorKey | null {
  const e = validateField(k, values(), config.allowedDomains);
  setFieldError(k, e);
  return e;
}

for (const k of KEYS) {
  const el = inputs[k];
  el.addEventListener('blur', (ev) => {
    if (k === 'email' && ev.relatedTarget === chip) return;
    validate(k);
  });
  // Fehler verschwindet, sobald er behoben ist. Neue Fehler erscheinen erst beim Verlassen.
  el.addEventListener('input', () => {
    if (errors[k] && !validateField(k, values(), config.allowedDomains)) setFieldError(k, null);
    if (k === 'email') updateChip();
    if (k === 'first' || k === 'last') updatePreview();
    hideFormError();
  });
}

/* ---------- Chip «@Domain anhängen» ---------- */
function updateChip(): void {
  const show = looksLikeLocalPart(inputs.email.value);
  chip.hidden = !show;
  chip.textContent = t('f.chip', { domain: config.defaultDomain });
}
chip.addEventListener('mousedown', (e) => e.preventDefault()); // Feld behält den Fokus
chip.addEventListener('click', () => {
  inputs.email.value = `${inputs.email.value.trim()}@${config.defaultDomain}`;
  chip.hidden = true;
  setFieldError('email', null);
  inputs.email.focus();
  inputs.email.setSelectionRange(inputs.email.value.length, inputs.email.value.length);
});

/* ---------- Live-Vorschau der Karte ---------- */
function updatePreview(): void {
  const el = $('preview-name');
  const n = `${inputs.first.value.trim()} ${inputs.last.value.trim()}`.trim();
  if (n) { el.removeAttribute('data-i18n'); el.textContent = n; }
  else { el.setAttribute('data-i18n', 'card.name.ph'); el.textContent = t('card.name.ph'); }
}
function updateValid(): void { $('preview-valid').textContent = formatDate(config.passExpiresAt, getLocale()); }

/* ---------- Formularweiter Hinweis ---------- */
function showFormError(key: MsgKey, withContact = false): void {
  formError.replaceChildren(t(key));
  if (withContact) formError.append(' ', mailLink(config.contactEmail));
  formError.dataset.key = key;
  formError.dataset.contact = withContact ? '1' : '';
  formError.hidden = false;
}
function hideFormError(): void { formError.hidden = true; formError.replaceChildren(); }

/* ---------- Absenden ---------- */
const FIELD_MAP: Record<string, FieldKey> = { first_name: 'first', last_name: 'last', email_work: 'email', email_private: 'private' };
const SERVER_ERR: Record<string, FieldErrorKey> = {
  'first_name': 'err.first', 'last_name': 'err.last', 'email_work:required': 'err.email.empty',
  'email_work:format': 'err.email.format', 'email_work:domain': 'err.email.domain',
  'email_private': 'err.private.format', 'email_private:same': 'err.private.same',
};

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (isBusy(submit)) return;
  hideFormError();
  let firstBad: FieldKey | null = null;
  for (const k of KEYS) if (validate(k) && !firstBad) firstBad = k;
  if (firstBad) { inputs[firstBad].focus(); return; }

  setBusy(submit, true);
  setSubmitLabel(true);
  const wait = MIN_FILL_MS - (Date.now() - startedAt);
  if (wait > 0) await sleep(wait);

  const res = await api.register({
    first_name: inputs.first.value.trim(),
    last_name: inputs.last.value.trim(),
    email_work: normalizeEmail(inputs.email.value),
    email_private: normalizeEmail(inputs.private.value),
    newsletter: $<HTMLInputElement>('newsletter').checked,
    locale: getLocale(),
    website: $<HTMLInputElement>('website').value,
    elapsed_ms: Date.now() - startedAt,
    privacy_version: config.privacyVersion,
    consent_text_version: config.consentTextVersion,
  });
  setBusy(submit, false);
  setSubmitLabel(false);

  if (res.ok) { sentEmail = normalizeEmail(inputs.email.value); showSent(); return; }
  switch (res.error) {
    case 'domain_not_allowed': setFieldError('email', 'err.email.domain'); inputs.email.focus(); break;
    case 'validation': {
      let focused = false;
      for (const [f, code] of Object.entries(res.fields ?? {})) {
        const k = FIELD_MAP[f]; const msg = SERVER_ERR[`${f}:${code}`] ?? SERVER_ERR[f];
        if (k && msg) { setFieldError(k, msg); if (!focused) { inputs[k].focus(); focused = true; } }
      }
      if (!focused) showFormError('err.generic');
      break;
    }
    case 'rate_limited': showFormError('err.rate', true); break;
    case 'network': case 'timeout': showFormError('err.network'); break;
    default: showFormError('err.generic');
  }
});

function setSubmitLabel(busy: boolean): void {
  const l = submit.querySelector<HTMLElement>('.btn__label');
  if (!l) return;
  l.dataset.i18n = busy ? 'cta.busy' : 'cta';
  l.textContent = t(busy ? 'cta.busy' : 'cta');
}

/* ---------- «Check dein Postfach» ---------- */
const sentBody = $('sent-body');
const resendBtn = $<HTMLButtonElement>('resend');
const sentStatus = $('sent-status');
let cooldown = 0;
let timer: number | undefined;

function renderSentBody(): void {
  const [a = '', b = ''] = t('sent.body', { email: '\u0000' }).split('\u0000');
  const strong = document.createElement('strong');
  strong.textContent = sentEmail;
  sentBody.replaceChildren(a, strong, b);
}
function renderResend(): void {
  resendBtn.disabled = cooldown > 0;
  resendBtn.textContent = cooldown > 0 ? t('sent.resend.wait', { s: cooldown }) : t('sent.resend');
}
function startCooldown(seconds = 60): void {
  cooldown = seconds;
  clearInterval(timer);
  renderResend();
  timer = window.setInterval(() => {
    cooldown = Math.max(0, cooldown - 1);
    renderResend();
    if (cooldown === 0) clearInterval(timer);
  }, 1000);
}
function showSent(): void {
  renderSentBody();
  sentStatus.textContent = '';
  showView('view-sent', [...VIEWS]);
  startCooldown();
}

resendBtn.addEventListener('click', async () => {
  if (cooldown > 0 || resendBtn.dataset.busy === '1') return;
  resendBtn.dataset.busy = '1';
  resendBtn.disabled = true;
  sentStatus.replaceChildren();
  const res = await api.resend({ email_work: sentEmail });
  resendBtn.dataset.busy = '';
  if (res.ok) { sentStatus.textContent = t('sent.resent'); startCooldown(); return; }
  if (res.error === 'rate_limited') sentStatus.replaceChildren(t('err.rate'), ' ', mailLink(config.contactEmail));
  else sentStatus.textContent = res.error === 'network' || res.error === 'timeout' ? t('err.network') : t('err.generic');
  renderResend();
});
$('wrong').addEventListener('click', () => {
  showView('view-form', [...VIEWS], false);
  inputs.email.focus();
  inputs.email.select();
});

/* ---------- Sprachwechsel ---------- */
onLocaleChange(() => {
  updateValid(); updateChip(); updatePreview();
  for (const k of KEYS) renderFieldError(k);
  if (!formError.hidden && formError.dataset.key) showFormError(formError.dataset.key as MsgKey, formError.dataset.contact === '1');
  if (!$('view-sent').hidden) { renderSentBody(); renderResend(); }
  setSubmitLabel(isBusy(submit));
});

applyI18n();
updateValid();
updateChip();
