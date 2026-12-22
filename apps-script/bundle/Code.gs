// ERZEUGT mit node dev/bundle-gas.mjs. Nicht von Hand ändern.

// ===== Config.js =====
/** Konfiguration, Spalten, Konstanten. Kein Zugriff auf Google-Dienste ausser in getConfig(). */
var TZ = 'Europe/Zurich';

var COLUMNS = [
  'member_id', 'created_at', 'confirmed_at', 'status', 'first_name', 'last_name', 'email_work', 'email_private',
  'newsletter_optin', 'newsletter_optin_at', 'privacy_version', 'consent_text_version', 'locale', 'platform',
  'pass_provider', 'pass_id', 'pass_expires_at', 'partner', 'discount_pct', 'source', 'migrated_at', 'notes'
];
var TOKEN_COLUMNS = ['token_hash', 'kind', 'member_id', 'created_at', 'expires_at', 'used_at'];
var LOG_COLUMNS = ['ts', 'event', 'member_id', 'detail'];
var SHEETS = { MEMBERS: 'Members', TOKENS: 'Tokens', DASH: 'Dashboard', LOG: 'Log', CONFIG: 'Config', ODOO: 'Export_Odoo', MIGRATION: 'Migration' };
var STATUS = { PENDING: 'pending', CONFIRMED: 'confirmed', PASS_CREATED: 'pass_created', INSTALLED: 'installed', EXPIRED: 'expired', ANONYMIZED: 'anonymized' };
/** Spalten, die beim Anonymisieren geleert werden (Rest bleibt für Statistik: member_id, Zeiten, Plattform, Sprache). */
var PII_COLUMNS = ['first_name', 'last_name', 'email_work', 'email_private', 'newsletter_optin_at', 'pass_id'];
var SECRET_KEY_RE = /KEY|SECRET|TOKEN|SALT|PASSWORD/i;

var CONFIG_DEFAULTS = {
  ALLOWED_DOMAINS: 'partner.example', TEST_MODE: 'false', TEST_DOMAINS: 'vicollective.ch', ALLOW_SUBDOMAINS: 'false',
  SITE_URL: 'https://example.invalid',
  PASS_VALID_FROM: '2027-01-01', PASS_EXPIRES_AT: '2027-03-31T23:59:00+02:00',
  MOCK_PROVIDER: 'true',
  PASSENTRY_BASE_URL: 'https://api.passentry.com', PASSENTRY_TEMPLATE_ID: '',
  PASSENTRY_FIELD_MAP: '{"full_name":"name","member_id":"mitgliedsnr"}', PASSENTRY_BARCODE: 'false',
  PASS_PROVIDER: '', PASSENTRY_FORM_URL: '', PASSENTRY_FORM_PARAMS: '{"first_name":"first_name","last_name":"last_name","member_id":"member_id"}', PASSENTRY_GROUP_TAG: 'pilot-2027',
  SENDER_NAME: 'ViCAFE Wallet', CONTACT_EMAIL: 'info@vicollective.ch',
  MAIL_PER_ADDRESS_PER_DAY: '3', MAIL_GLOBAL_PER_DAY: '1000', MAIL_QUOTA_RESERVE: '100',
  BURST_PER_MINUTE: '40', MIN_FILL_MS: '2000',
  TOKEN_TTL_HOURS: '48', HANDOFF_TTL_HOURS: '48',
  DELETE_ALLOWED_EMAILS: '',
  PARTNER: 'Partner', DISCOUNT_PCT: '20', SOURCE: 'pilot-2027', MEMBER_ID_PREFIX: 'PTN-', ODOO_TAG: 'Partner Pilot',
  TURNSTILE_ENABLED: 'false'
};

function csvList_(s) {
  return String(s || '').split(',').map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
}
function num_(v, d) { var n = Number(v); return isFinite(n) && v !== '' && v != null ? n : d; }

/** Reine Funktion: Script Properties (Strings) → typisierte Konfiguration mit Standardwerten. */
function parseConfig(props) {
  var p = {}, k;
  for (k in CONFIG_DEFAULTS) p[k] = CONFIG_DEFAULTS[k];
  for (k in (props || {})) if (props[k] !== '' && props[k] != null) p[k] = props[k];
  var testMode = String(p.TEST_MODE).toLowerCase() === 'true';
  var domains = csvList_(p.ALLOWED_DOMAINS);
  if (testMode) domains = domains.concat(csvList_(p.TEST_DOMAINS));
  return {
    raw: p,
    testMode: testMode,
    allowedDomains: domains,
    allowSubdomains: String(p.ALLOW_SUBDOMAINS).toLowerCase() === 'true',
    siteUrl: String(p.SITE_URL).replace(/\/+$/, ''),
    passValidFrom: p.PASS_VALID_FROM,
    passExpiresAt: p.PASS_EXPIRES_AT,
    mockProvider: String(p.MOCK_PROVIDER).toLowerCase() === 'true',
    senderName: p.SENDER_NAME,
    contactEmail: p.CONTACT_EMAIL,
    mailPerAddressPerDay: num_(p.MAIL_PER_ADDRESS_PER_DAY, 3),
    mailGlobalPerDay: num_(p.MAIL_GLOBAL_PER_DAY, 1000),
    mailQuotaReserve: num_(p.MAIL_QUOTA_RESERVE, 100),
    burstPerMinute: num_(p.BURST_PER_MINUTE, 40),
    minFillMs: num_(p.MIN_FILL_MS, 2000),
    tokenTtlHours: num_(p.TOKEN_TTL_HOURS, 48),
    handoffTtlHours: num_(p.HANDOFF_TTL_HOURS, 48),
    deleteAllowedEmails: String(p.DELETE_ALLOWED_EMAILS || '').split(/[,;\s]+/).map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean),
    partner: p.PARTNER, discountPct: num_(p.DISCOUNT_PCT, 20), source: p.SOURCE,
    memberIdPrefix: p.MEMBER_ID_PREFIX, odooTag: p.ODOO_TAG,
    turnstileEnabled: String(p.TURNSTILE_ENABLED).toLowerCase() === 'true' && !!p.TURNSTILE_SECRET
  };
}

function getConfig() { return parseConfig(PropertiesService.getScriptProperties().getProperties()); }

// ===== Lib.js =====
/** Reine Hilfsfunktionen (Normalisierung, Validierung, Zeilenbau, Formel-Schutz). */

function isoZurich(d) { return Utilities.formatDate(d, TZ, "yyyy-MM-dd'T'HH:mm:ssXXX"); }

function sha256Hex(s) {
  var b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8);
  return b.map(function (x) { var v = (x < 0 ? x + 256 : x).toString(16); return v.length === 1 ? '0' + v : v; }).join('');
}
/** 256 Bit: SHA-256 über drei zufällige UUIDs (je 122 Bit Zufall). Ausgabe: 64 Hex-Zeichen. */
function newToken() { return sha256Hex(Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid()); }
function isTokenShape(t) { return typeof t === 'string' && /^[a-f0-9]{64}$/.test(t); }

function addHours(d, h) { return new Date(d.getTime() + h * 3600000); }
function addMonths(d, m) { var x = new Date(d.getTime()); x.setUTCMonth(x.getUTCMonth() + m); return x; }

/** Zellwerte gegen Formel-Injection neutralisieren (=, +, -, @, Tab, CR; auch nach führenden Leerzeichen). */
function sanitizeCell(v) {
  if (typeof v !== 'string') return v;
  return /^\s*[=+\-@\t\r]/.test(v) ? "'" + v : v;
}

function str_(v) { return v == null ? '' : String(v); }

/** E-Mail prüfen und normalisieren. opts.stripTag: «+tag» im lokalen Teil entfernen (Duplikatprüfung). */
function parseEmail(raw, opts) {
  opts = opts || {};
  var s = str_(raw).trim().toLowerCase();
  if (!s) return { ok: false, reason: 'required' };
  if (s.length > 254 || /[^\x21-\x7e]/.test(s)) return { ok: false, reason: 'format' };
  var at = s.indexOf('@');
  if (at < 1 || at !== s.lastIndexOf('@')) return { ok: false, reason: 'format' };
  var local = s.slice(0, at), domain = s.slice(at + 1).replace(/\.$/, '');
  if (opts.stripTag) { var plus = local.indexOf('+'); if (plus > 0) local = local.slice(0, plus); }
  if (local.length > 64 || /\.\./.test(local) || !/^[a-z0-9](?:[a-z0-9._+-]*[a-z0-9])?$/.test(local)) return { ok: false, reason: 'format' };
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(domain)) return { ok: false, reason: 'format' };
  return { ok: true, email: local + '@' + domain, local: local, domain: domain };
}

function domainAllowed(domain, cfg) {
  var list = cfg.allowedDomains || [];
  if (list.indexOf(domain) >= 0) return true;
  if (cfg.allowSubdomains) for (var i = 0; i < list.length; i++) if (domain.slice(-(list[i].length + 1)) === '.' + list[i]) return true;
  return false;
}

/** Name bereinigen: NFC, Steuerzeichen und <> raus, Leerraum bündeln. Gibt null zurück, wenn ungültig. */
function parseName(raw) {
  var s = str_(raw);
  try { s = s.normalize('NFC'); } catch (e) { /* ältere Laufzeit */ }
  s = s.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s || s.length > 60 || !/\p{L}/u.test(s)) return null;
  return s;
}

function pad_(n, width) { var s = String(n); while (s.length < width) s = '0' + s; return s; }
function formatMemberId(n, prefix) { return (prefix || 'PTN-') + pad_(n, 6); }
function parseMemberNo(id) { var m = /(\d+)$/.exec(str_(id)); return m ? Number(m[1]) : 0; }

function toBool_(v) { return v === true || /^(true|ja|yes|1)$/i.test(str_(v)); }

function memberToRow(m) {
  return COLUMNS.map(function (c) { var v = m[c]; return v == null ? '' : sanitizeCell(v); });
}
function rowToMember(row) {
  var m = {};
  COLUMNS.forEach(function (c, i) { m[c] = row[i] === undefined ? '' : row[i]; });
  m.newsletter_optin = toBool_(m.newsletter_optin);
  return m;
}
function tokenToRow(t) { return TOKEN_COLUMNS.map(function (c) { return t[c] == null ? '' : t[c]; }); }
function rowToToken(row) { var t = {}; TOKEN_COLUMNS.forEach(function (c, i) { t[c] = row[i] === undefined ? '' : row[i]; }); return t; }

function ymd(d) { return isoZurich(d).slice(0, 10).replace(/-/g, ''); }

function validLocale(l) { return l === 'en' ? 'en' : 'de'; }
function validPlatform(p) { return p === 'ios' || p === 'android' || p === 'desktop' ? p : ''; }
function validVersion(v, fallback) { var s = str_(v); return /^[A-Za-z0-9._-]{1,32}$/.test(s) ? s : fallback; }

function maskEmail(e) { var a = str_(e).split('@'); return a.length === 2 ? a[0].charAt(0) + '***@' + a[1] : ''; }

function csvEscape(v) {
  var s = str_(sanitizeCell(v));
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function toCsv(header, rows) {
  var lines = [header.map(csvEscape).join(',')];
  rows.forEach(function (r) { lines.push(r.map(csvEscape).join(',')); });
  return lines.join('\r\n') + '\r\n';
}

// ===== Mail.js =====
/** Bestätigungsmail: HTML im ViCAFE-Stil plus Text-Fallback. Ein Button, keine Bilder, kein Tracking. */

function escapeHtml(s) {
  return str_(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

var MAIL_TEXT = {
  de: {
    subject: function (p) { return 'Deine ViCAFE-Karte für ' + p + '-Mitarbeitende'; },
    hello: function (n) { return n ? 'Hallo ' + n + ',' : 'Hallo,'; },
    lead: function (p) { return 'schön, dass du dabei bist. Mit einem Klick bestätigen wir deine ' + p + '-Adresse und erstellen deine Karte für Apple oder Google Wallet.'; },
    button: 'Karte erstellen',
    valid: function (h) { return 'Der Link ist ' + h + ' Stunden gültig.'; },
    fallback: 'Funktioniert der Button nicht? Kopiere diesen Link in deinen Browser:',
    ignore: 'Du hast die Karte nicht angefordert? Dann ignoriere diese Mail, es passiert nichts.',
    tagline: 'Culinary & Espresso Bars',
    perkShort: 'Dein Kaffeevorteil',
    perk: '20 % auf alle Kaffeegetränke in allen ViCAFE Espresso Bars.',
    foot: 'ViCOLLECTIVE AG, Untergass 13, 8193 Eglisau'
  },
  en: {
    subject: function (p) { return 'Your ViCAFE card for ' + p + ' employees'; },
    hello: function (n) { return n ? 'Hi ' + n + ',' : 'Hi,'; },
    lead: function (p) { return 'great to have you on board. One click confirms your ' + p + ' address and creates your card for Apple or Google Wallet.'; },
    button: 'Create my card',
    valid: function (h) { return 'The link is valid for ' + h + ' hours.'; },
    fallback: 'Button not working? Copy this link into your browser:',
    ignore: 'You did not request the card? Then simply ignore this email, nothing will happen.',
    tagline: 'Culinary & Espresso Bars',
    perkShort: 'Your coffee perk',
    perk: '20 % off all coffee drinks at every ViCAFE espresso bar.',
    foot: 'ViCOLLECTIVE AG, Untergass 13, 8193 Eglisau'
  }
};

/** p: {firstName, link, locale, ttlHours, contactEmail, partner}. Gibt {subject, text, html} zurück. */
function buildConfirmMail(p) {
  var t = MAIL_TEXT[validLocale(p.locale)];
  var name = str_(p.firstName);
  var partner = str_(p.partner) || 'Partner';
  var subject = t.subject(partner), lead = t.lead(partner);
  var link = str_(p.link);
  var text = [
    t.hello(name), '', lead, '', t.perk, '', t.button + ': ' + link, '', t.valid(p.ttlHours), '',
    t.ignore, '', p.contactEmail, t.foot
  ].join('\n');
  var F = 'font-family:Helvetica,Arial,sans-serif;';
  var tag = escapeHtml(partner) + ' ' + escapeHtml(String(p.discountPct || 20)) + ' %';
  var html =
    '<!doctype html><html lang="' + validLocale(p.locale) + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>' + escapeHtml(subject) + '</title></head>' +
    '<body style="margin:0;padding:0;background:#F7F4F3;">' +
    '<div style="display:none;max-height:0;overflow:hidden;opacity:0;">' + escapeHtml(t.perk) + '</div>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7F4F3;"><tr><td align="center" style="padding:24px 12px;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border-radius:20px;overflow:hidden;">' +
    // Kopfband in Amber mit Wortmarke
    '<tr><td align="center" bgcolor="#E6B97D" style="background:#E6B97D;padding:28px 32px 24px;' + F + 'color:#262626;">' +
    '<div style="font-size:30px;line-height:34px;font-weight:700;letter-spacing:4px;">ViCAFE</div>' +
    '<div style="margin-top:6px;font-size:11px;line-height:16px;letter-spacing:3px;text-transform:uppercase;color:#55411F;">' + escapeHtml(t.tagline) + '</div></td></tr>' +
    // Text
    '<tr><td style="padding:32px 32px 0;' + F + 'font-size:16px;line-height:25px;color:#262626;">' +
    '<p style="margin:0 0 12px;font-size:20px;line-height:28px;font-weight:600;">' + escapeHtml(t.hello(name)) + '</p><p style="margin:0 0 24px;">' + escapeHtml(lead) + '</p></td></tr>' +
    // Kartenvorschau
    '<tr><td style="padding:0 32px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#E6B97D;border-radius:16px;"><tr>' +
    '<td style="padding:20px 22px;' + F + 'color:#262626;font-size:13px;line-height:18px;letter-spacing:2px;text-transform:uppercase;"><b style="font-size:16px;letter-spacing:3px;">ViCAFE</b></td>' +
    '<td align="right" style="padding:20px 22px;"><span style="display:inline-block;padding:6px 14px;background:#262626;border-radius:999px;' + F + 'font-size:14px;font-weight:600;color:#E6B97D;">' + tag + '</span></td></tr>' +
    '<tr><td colspan="2" style="padding:6px 22px 22px;' + F + 'font-size:20px;line-height:26px;font-weight:500;color:#262626;">' + escapeHtml(t.perkShort) + '</td></tr></table></td></tr>' +
    '<tr><td style="padding:14px 32px 0;' + F + 'font-size:14px;line-height:21px;color:#5A5655;">' + escapeHtml(t.perk) + '</td></tr>' +
    // Button
    '<tr><td style="padding:28px 32px 0;"><table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr><td align="center" bgcolor="#262626" style="background:#262626;border-radius:14px;">' +
    '<a href="' + escapeHtml(link) + '" style="display:block;padding:18px 28px;' + F + 'font-size:17px;font-weight:600;color:#E6B97D;text-decoration:none;">' + escapeHtml(t.button) + '</a>' +
    '</td></tr></table></td></tr>' +
    '<tr><td style="padding:20px 32px 0;' + F + 'font-size:13px;line-height:20px;color:#5A5655;">' + escapeHtml(t.valid(p.ttlHours)) + '<br>' + escapeHtml(t.fallback) + '<br><span style="word-break:break-all;color:#262626;">' + escapeHtml(link) + '</span></td></tr>' +
    '<tr><td style="padding:28px 32px 0;"><div style="border-top:1px solid #E2DCD8;font-size:0;line-height:0;">&nbsp;</div></td></tr>' +
    '<tr><td style="padding:16px 32px 32px;' + F + 'font-size:12px;line-height:18px;color:#86807D;">' + escapeHtml(t.ignore) + '<br>' + escapeHtml(p.contactEmail) + ' · ' + escapeHtml(t.foot) + '</td></tr>' +
    '</table></td></tr></table></body></html>';
  return { subject: subject, text: text, html: html };
}

/** Versand über MailApp aus dem Konto, das die Web-App bereitstellt. Absendername aus SENDER_NAME. */
function sendMailReal(msg, to, cfg) {
  MailApp.sendEmail({ to: to, subject: msg.subject, body: msg.text, htmlBody: msg.html, name: cfg.senderName, replyTo: cfg.contactEmail, noReply: false });
}

// ===== Providers.js =====
/**
 * WalletProvider (Schnittstelle, JS hat keine Interfaces, daher als Vertrag):
 *   createPass(member)      → { pass_id }            idempotent pro member_id, nie zwei Karten für dieselbe Person
 *   getInstallLinks(pass_id)→ { apple, google }      URLs zum Hinzufügen
 *   expirePass(pass_id)     → void                   Karte beim Anbieter ablaufen lassen
 *   deletePass(pass_id)     → void                   Karte und deren Daten beim Anbieter löschen (nicht umkehrbar)
 * Fehler: ProviderError werfen. Neue Anbieter (PassKit, Passcreator) = neue Klasse mit denselben vier Methoden.
 */
function ProviderError(message, code) { this.name = 'ProviderError'; this.message = message; this.code = code || 'provider'; }
ProviderError.prototype = Object.create(Error.prototype);

/** Lokale Entwicklung und Tests. Erzeugt keine echten Karten. */
function MockProvider(cfg) { this.cfg = cfg; this.created = {}; }
MockProvider.prototype.createPass = function (member) {
  var id = 'mock-' + member.member_id;
  this.created[member.member_id] = id;
  return { pass_id: id };
};
MockProvider.prototype.getInstallLinks = function (passId) {
  return { apple: this.cfg.siteUrl + '/mock/' + passId + '.pkpass', google: 'https://pay.google.com/gp/v/save/' + passId };
};
MockProvider.prototype.expirePass = function () { /* nichts zu tun */ };
MockProvider.prototype.deletePass = function (passId) { (this.deleted = this.deleted || []).push(passId); };

/**
 * PassEntry (https://docs.passentry.com/api-reference/v1). Gelesen und gegen die OpenAPI-Beschreibung gebaut:
 *  - Auth: Bearer-Token, nur HTTPS. Rate-Limit 10 Anfragen/s pro Endpunkt (wir machen pro Anmeldung 2 bis 3 Anfragen).
 *  - Anlegen: POST /api/v1/passes?passTemplate=<id>&extId=<member_id>, Body {pass:{...}}. extId = Mitgliedsnummer, damit ein
 *    Wiederholungsversuch keine zweite Karte erzeugt (wir suchen vorher per extId).
 *  - Ablauf: pass.expiresAt (UTC). Die Karte wird dann bei PassEntry automatisch deaktiviert (stündlich verarbeitet).
 *  - Name/Nummer auf der Karte: Werte pro Karte als pass.<feldId> = {value}. PassEntry nennt das "open beta, nur API, auf Anfrage".
 *    Welche Template-Felder gefüllt werden, steht in PASSENTRY_FIELD_MAP (JSON: Quelle → Template-Feld-ID).
 *  - Installationslink: die gehostete Seite (downloadUrl) erkennt iPhone/Android selbst und zeigt am Desktop einen QR-Code.
 * http ist austauschbar (Tests): http(method, path, bodyObjectOrNull) → {code, json, headers}.
 */
var PASSENTRY_FIELD_SOURCES = ['first_name', 'last_name', 'full_name', 'member_id', 'valid_until', 'discount', 'partner'];

function PassEntryProvider(cfg, http) {
  this.cfg = cfg;
  this.http = http || passEntryHttp_(cfg);
  this.templateId = String(cfg.raw.PASSENTRY_TEMPLATE_ID || '');
  this.fieldMap = parseFieldMap_(cfg.raw.PASSENTRY_FIELD_MAP);
  this.barcode = String(cfg.raw.PASSENTRY_BARCODE || 'false').toLowerCase() === 'true';
  this.sleep = function (ms) { Utilities.sleep(ms); };
}

/** JSON → {quelle: feldId}. Ungültiges oder Unbekanntes wird ignoriert (Karte entsteht dann ohne dieses Feld). */
function parseFieldMap_(raw) {
  var map = {};
  try {
    var o = JSON.parse(raw || '{}');
    PASSENTRY_FIELD_SOURCES.forEach(function (k) { if (typeof o[k] === 'string' && /^[\w\-.äöüÄÖÜ]{1,64}$/.test(o[k])) map[k] = o[k]; });
  } catch (e) { /* leer lassen */ }
  return map;
}

function passEntryHttp_(cfg) {
  var base = String(cfg.raw.PASSENTRY_BASE_URL || 'https://api.passentry.com').replace(/\/+$/, '');
  var key = cfg.raw.PASSENTRY_API_KEY;
  return function (method, path, body) {
    if (!key) throw new ProviderError('PASSENTRY_API_KEY fehlt', 'provider');
    var opts = { method: method.toLowerCase(), muteHttpExceptions: true, contentType: 'application/json', headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' } };
    if (body) opts.payload = JSON.stringify(body);
    var res = UrlFetchApp.fetch(base + path, opts);
    var json = null;
    try { json = JSON.parse(res.getContentText()); } catch (e) { json = null; }
    return { code: res.getResponseCode(), json: json, headers: res.getHeaders() };
  };
}

function ddmmyyyy_(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));
  return m ? m[3] + '.' + m[2] + '.' + m[1] : '';
}

/** Anfrage mit Wiederholung bei 429 und 5xx (kurzes Backoff mit Zufall, maximal 3 Versuche). */
PassEntryProvider.prototype.call_ = function (method, path, body) {
  var attempt = 0, res;
  while (true) {
    res = this.http(method, path, body);
    if ((res.code === 429 || res.code >= 500) && attempt < 2) {
      var wait = 400 * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
      var ra = res.headers && Number(res.headers['x-rate-limit-retry-after']);
      if (isFinite(ra) && ra > 0 && ra < 5) wait = Math.max(wait, ra * 1000);
      this.sleep(wait);
      attempt++;
      continue;
    }
    return res;
  }
};

PassEntryProvider.prototype.fail_ = function (res, what) {
  var detail = res.json && res.json.errors ? JSON.stringify(res.json.errors).slice(0, 200) : '';
  var code = res.code === 401 || res.code === 403 ? 'provider_auth' : res.code === 404 ? 'provider_not_found' : res.code === 429 ? 'provider_rate' : 'provider';
  return new ProviderError('PassEntry ' + what + ' fehlgeschlagen (HTTP ' + res.code + ') ' + detail, code);
};

PassEntryProvider.prototype.findPass_ = function (idOrExtId) {
  var res = this.call_('GET', '/api/v1/passes/' + encodeURIComponent(idOrExtId), null);
  if (res.code === 404) return null;
  if (res.code !== 200 || !res.json || !res.json.data) throw this.fail_(res, 'Abfrage');
  return res.json.data;
};

/** Werte für das Template, nur die in PASSENTRY_FIELD_MAP zugeordneten Felder. */
/** Werte, die auf die Karte können. Gemeinsam für API- und Formular-Variante. */
function memberSources_(member, cfg) {
  return {
    first_name: member.first_name, last_name: member.last_name,
    full_name: (member.first_name + ' ' + member.last_name).trim(),
    member_id: member.member_id,
    valid_until: ddmmyyyy_(member.pass_expires_at || cfg.passExpiresAt),
    discount: cfg.partner + ' ' + cfg.discountPct + ' %',
    partner: cfg.partner
  };
}

/** Werte für das Template, nur die in PASSENTRY_FIELD_MAP zugeordneten Felder. */
PassEntryProvider.prototype.fieldValues_ = function (member) {
  var src = memberSources_(member, this.cfg);
  var out = {};
  for (var k in this.fieldMap) if (src[k]) out[this.fieldMap[k]] = { value: String(src[k]) };
  return out;
};

PassEntryProvider.prototype.createPass = function (member) {
  if (!this.templateId) throw new ProviderError('PASSENTRY_TEMPLATE_ID fehlt', 'provider');
  var existing = this.findPass_(member.member_id); // idempotent: Wiederholung findet die bereits angelegte Karte
  if (existing) return { pass_id: existing.id };

  var pass = this.fieldValues_(member);
  pass.expiresAt = new Date(this.cfg.passExpiresAt).toISOString();
  if (this.barcode) pass.barcode = { enabled: true, type: 'qr', source: 'custom', value: member.member_id, displayText: false };

  var path = '/api/v1/passes?passTemplate=' + encodeURIComponent(this.templateId) + '&extId=' + encodeURIComponent(member.member_id);
  var res = this.call_('POST', path, { pass: pass });
  if (res.code === 200 || res.code === 201) {
    if (!res.json || !res.json.data || !res.json.data.id) throw this.fail_(res, 'Antwort');
    return { pass_id: res.json.data.id };
  }
  // Parallel angelegt (extId schon vergeben)? Dann die vorhandene Karte verwenden.
  if (res.code === 409 || res.code === 422 || res.code === 400) {
    var again = this.findPass_(member.member_id);
    if (again) return { pass_id: again.id };
  }
  throw this.fail_(res, 'Anlegen');
};

PassEntryProvider.prototype.getInstallLinks = function (passId) {
  var data = this.findPass_(passId);
  var url = data && data.attributes && data.attributes.downloadUrl;
  if (!url || !/^https:\/\//.test(url)) throw new ProviderError('PassEntry lieferte keinen Download-Link', 'provider');
  return { apple: url, google: url };
};

PassEntryProvider.prototype.expirePass = function (passId) {
  var res = this.call_('PATCH', '/api/v1/passes/' + encodeURIComponent(passId), { passAction: 'deactivate' });
  if (res.code !== 200 && res.code !== 202 && res.code !== 404) throw this.fail_(res, 'Deaktivieren');
};

/** Löschung: Karte deaktivieren, dann «Nullify» (entfernt Name usw. bei PassEntry). Nicht umkehrbar. 404 = schon weg. */
PassEntryProvider.prototype.deletePass = function (passId) {
  this.expirePass(passId);
  var res = this.call_('POST', '/api/v1/passes/' + encodeURIComponent(passId) + '/nullify', null);
  if (res.code !== 200 && res.code !== 202 && res.code !== 404) throw this.fail_(res, 'Löschen');
};


/**
 * PassEntry-Formular («Pass forms», form.passentry.com): Karte entsteht, wenn die Person die Formular-Adresse öffnet.
 * Name und Nummer reisen als Adress-Parameter mit (Template: «Custom query parameters», Formular ohne eigene Felder).
 * Kein API-Zugriff nötig. Grenzen: keine Zuordnung Karte ↔ Person (pass_id ist nur «form:<Nummer>»), kein Ablaufdatum pro Karte,
 * Löschen und Deaktivieren per Gruppen-Tag von Hand im PassEntry-Dashboard.
 */
function PassEntryFormProvider(cfg) {
  this.cfg = cfg;
  this.base = String(cfg.raw.PASSENTRY_FORM_URL || '');
  this.params = parseFieldMap_(cfg.raw.PASSENTRY_FORM_PARAMS);
  this.groupTag = String(cfg.raw.PASSENTRY_GROUP_TAG || '');
  this.manualDelete = true;
}
PassEntryFormProvider.prototype.createPass = function (member) {
  if (!/^https:\/\/form\.passentry\.com\/[A-Za-z0-9._~\-\/]+$/.test(this.base)) throw new ProviderError('PASSENTRY_FORM_URL fehlt oder ist ungültig', 'provider');
  return { pass_id: 'form:' + member.member_id };
};
PassEntryFormProvider.prototype.getInstallLinks = function (passId, member) {
  if (!member) throw new ProviderError('Mitglied fehlt für den Formular-Link', 'provider');
  var src = memberSources_(member, this.cfg), q = [];
  for (var k in this.params) if (src[k]) q.push(encodeURIComponent(this.params[k]) + '=' + encodeURIComponent(String(src[k])));
  if (this.groupTag && /^[a-z0-9-]{1,64}$/.test(this.groupTag)) q.push('groupTag=' + this.groupTag);
  var url = this.base + (q.length ? '?' + q.join('&') : '');
  return { apple: url, google: url };
};
PassEntryFormProvider.prototype.expirePass = function () { /* von Hand im Dashboard (Gruppen-Tag) */ };
PassEntryFormProvider.prototype.deletePass = function () { /* von Hand im Dashboard */ };

/** PASS_PROVIDER: mock | passentry | passentry_form. Ohne Angabe gilt MOCK_PROVIDER (true = mock, sonst passentry). */
function providerKind_(cfg) {
  var k = String(cfg.raw.PASS_PROVIDER || '').toLowerCase();
  if (k === 'mock' || k === 'passentry' || k === 'passentry_form') return k;
  return cfg.mockProvider ? 'mock' : 'passentry';
}
function getProvider(cfg) {
  var k = providerKind_(cfg);
  if (k === 'mock') return new MockProvider(cfg);
  if (k === 'passentry_form') return new PassEntryFormProvider(cfg);
  return new PassEntryProvider(cfg);
}

// ===== Retention.js =====
/**
 * Aufbewahrung. Es wird NICHTS automatisch gelöscht:
 *  - Der tägliche Lauf setzt Karten nach PASS_EXPIRES_AT nur im Sheet auf «expired».
 *  - Löschen passiert nur von Hand über das Menü «Karten jetzt löschen» (nur für DELETE_ALLOWED_EMAILS).
 */

function anonymizeMember(m, now, note) {
  var out = {};
  for (var k in m) out[k] = m[k];
  PII_COLUMNS.forEach(function (c) { out[c] = ''; });
  out.status = STATUS.ANONYMIZED;
  out.notes = note || 'anonymized ' + isoZurich(now).slice(0, 10);
  return out;
}

/** Reine Planung des täglichen Laufs: nur Status «expired». */
function planRetention(members, now, cfg) {
  var expiresAt = new Date(cfg.passExpiresAt);
  var stats = { expired: 0 };
  var out = members.map(function (m) {
    if (now.getTime() > expiresAt.getTime() && (m.status === STATUS.CONFIRMED || m.status === STATUS.PASS_CREATED || m.status === STATUS.INSTALLED)) {
      stats.expired++; var c = {}; for (var k in m) c[k] = m[k]; c.status = STATUS.EXPIRED; return c;
    }
    return m;
  });
  return { members: out, stats: stats };
}

/** Wer «Karten jetzt löschen» ausführen darf (Liste in DELETE_ALLOWED_EMAILS, leer = niemand). */
function isCleanupAllowed(email, cfg) {
  var e = String(email || '').trim().toLowerCase();
  return !!e && cfg.deleteAllowedEmails.indexOf(e) !== -1;
}

/**
 * Trockenlauf. Betroffen sind alle Zeilen, die noch nicht anonymisiert sind.
 *  - cards: Zeilen mit Karte (pass_id), die beim Anbieter gelöscht wird
 *  - anonymize: Zeilen, die anonymisiert werden (alle ohne migrated_at)
 *  - kept: Zeilen mit migrated_at: Karte wird gelöscht, die Zeile bleibt (pass_id geleert)
 */
function planCardCleanup(members) {
  var open = members.filter(function (m) { return m.status !== STATUS.ANONYMIZED; });
  var kept = open.filter(function (m) { return !!m.migrated_at; });
  return {
    cards: open.filter(function (m) { return !!m.pass_id; }).length,
    anonymize: open.length - kept.length,
    kept: kept.length
  };
}

/**
 * Ausführen. Löscht Karten beim Anbieter und anonymisiert die Zeilen (ausser migrated_at).
 * Schlägt das Löschen einer Karte fehl, bleibt die Zeile unverändert (kann wiederholt werden).
 * Zeitbudget (Apps Script bricht nach 6 Minuten ab): bei Überschreiten stoppen, erneut ausführen setzt fort.
 * deps: { provider, now(): Date, sleep(ms), budgetMs, pauseMs }
 */
function runCardCleanup(members, deps) {
  var start = deps.now().getTime();
  var stats = { cardsDeleted: 0, anonymized: 0, kept: 0, failed: 0, remaining: 0, manualDelete: !!deps.provider.manualDelete };
  var doneIds = {};
  var stopped = false;
  var out = members.map(function (m) {
    if (m.status === STATUS.ANONYMIZED) return m;
    if (!m.pass_id && m.migrated_at) return m;
    if (stopped || deps.now().getTime() - start > deps.budgetMs) { stopped = true; stats.remaining++; return m; }
    if (m.pass_id) {
      try { deps.provider.deletePass(m.pass_id); stats.cardsDeleted++; } catch (e) { stats.failed++; return m; }
      if (deps.pauseMs) deps.sleep(deps.pauseMs);
    }
    doneIds[m.member_id] = true;
    var day = isoZurich(deps.now()).slice(0, 10);
    if (m.migrated_at) {
      var c = {}; for (var k in m) c[k] = m[k];
      c.pass_id = ''; c.notes = (m.notes ? m.notes + '; ' : '') + 'card deleted ' + day;
      stats.kept++; return c;
    }
    stats.anonymized++;
    return anonymizeMember(m, deps.now(), 'cards deleted ' + day);
  });
  return { members: out, stats: stats, doneIds: doneIds };
}

// ===== Service.js =====
/**
 * Geschäftslogik. Alle Abhängigkeiten werden übergeben (Sheet, Mail, Anbieter, Zeit, Sperre, Zähler),
 * damit sie ohne Google-Konto getestet werden kann. Verdrahtung mit den echten Diensten: Code.js.
 *
 * Antworten sind immer {ok:true,...} oder {ok:false,error:<Code>} mit HTTP 200 (Apps Script setzt keine Statuscodes).
 * Fehlercodes: validation, domain_not_allowed, rate_limited, token_invalid, token_expired, token_used, provider, server.
 * Antworten verraten nie, ob eine Adresse schon registriert ist.
 */
function createService(d) {
  var cfg = d.cfg, store = d.store;

  function ok(x) { var o = { ok: true }; for (var k in (x || {})) o[k] = x[k]; return o; }
  function fail(code, x) { var o = { ok: false, error: code }; for (var k in (x || {})) o[k] = x[k]; return o; }
  function iso(date) { return isoZurich(date); }
  function addrKey(email) { return 'att:' + sha256Hex(d.salt + email); }

  /** Gemeinsame Sperren vor jedem Mailversand. Gibt null oder eine Fehlerantwort zurück. */
  function mailGate(member) {
    var now = d.now();
    if (d.counters.mailsToday(ymd(now)) >= cfg.mailGlobalPerDay) { store.log('rate_limited', member ? member.member_id : '', 'global_day'); return fail('rate_limited'); }
    if (d.quota() <= cfg.mailQuotaReserve) { store.log('rate_limited', member ? member.member_id : '', 'quota'); return fail('rate_limited'); }
    if (member) {
      var since = iso(addHours(now, -24));
      if (store.countMailTokensSince(member.member_id, since) >= cfg.mailPerAddressPerDay) { store.log('rate_limited', member.member_id, 'address_day'); return fail('rate_limited'); }
    }
    return null;
  }

  function sendConfirmation(member) {
    var now = d.now(), token = d.newToken();
    store.addToken({ token_hash: sha256Hex(token), kind: 'mail', member_id: member.member_id, created_at: iso(now), expires_at: iso(addHours(now, cfg.tokenTtlHours)), used_at: '' });
    var msg = buildConfirmMail({ firstName: member.first_name, link: cfg.siteUrl + '/karte/?t=' + token, locale: member.locale, ttlHours: cfg.tokenTtlHours, contactEmail: cfg.contactEmail, partner: cfg.partner, discountPct: cfg.discountPct });
    d.sendMail(msg, member.email_work);
    d.counters.addMail(ymd(now));
    store.log('mail_sent', member.member_id, 'confirm');
  }

  function register(input) {
    if (cfg.turnstileEnabled && !d.turnstile(str_(input.turnstile_token))) return fail('validation');
    // Bots: Honeypot oder zu schnell → stillschweigend «ok», es passiert nichts
    if (str_(input.website).trim() !== '') { store.log('bot', '', 'honeypot'); return ok(); }
    if (!(Number(input.elapsed_ms) >= cfg.minFillMs)) { store.log('bot', '', 'too_fast'); return ok(); }
    if (d.cache.incr('burst:' + iso(d.now()).slice(0, 16), 90) > cfg.burstPerMinute) return fail('rate_limited');

    var fields = {};
    var first = parseName(input.first_name), last = parseName(input.last_name);
    if (!first) fields.first_name = 'required';
    if (!last) fields.last_name = 'required';
    var work = parseEmail(input.email_work, { stripTag: true });
    if (!work.ok) fields.email_work = work.reason;
    var priv = { ok: true, email: '' };
    if (str_(input.email_private).trim() !== '') {
      priv = parseEmail(input.email_private, {});
      if (!priv.ok) fields.email_private = 'format';
    }
    if (Object.keys(fields).length) return fail('validation', { fields: fields });
    if (!domainAllowed(work.domain, cfg)) return fail('domain_not_allowed');
    if (priv.email && domainAllowed(priv.domain, cfg)) return fail('validation', { fields: { email_private: 'same' } });

    if (d.cache.incr(addrKey(work.email), 21600) > cfg.mailPerAddressPerDay) return fail('rate_limited');

    return d.lock(function () {
      var now = d.now();
      var existing = store.findMemberByEmail(work.email);
      var gate = mailGate(existing);
      if (gate) return gate;
      var newsletter = toBool_(input.newsletter);
      var consent = {
        privacy_version: validVersion(input.privacy_version, ''), consent_text_version: validVersion(input.consent_text_version, ''),
        email_private: priv.email, newsletter_optin: newsletter, newsletter_optin_at: newsletter ? iso(now) : '',
        first_name: first, last_name: last, locale: validLocale(input.locale)
      };
      var member;
      if (!existing) {
        member = store.createMember({
          created_at: iso(now), confirmed_at: '', status: STATUS.PENDING, email_work: work.email,
          platform: '', pass_provider: '', pass_id: '', pass_expires_at: '', partner: cfg.partner, discount_pct: cfg.discountPct,
          source: cfg.source, migrated_at: '', notes: '',
          first_name: consent.first_name, last_name: consent.last_name, email_private: consent.email_private,
          newsletter_optin: consent.newsletter_optin, newsletter_optin_at: consent.newsletter_optin_at,
          privacy_version: consent.privacy_version, consent_text_version: consent.consent_text_version, locale: consent.locale
        });
        store.log('register', member.member_id, 'new');
      } else if (existing.status === STATUS.PENDING) {
        // Noch nicht bestätigt: letzte Eingabe gilt (Tippfehler korrigieren). Bestätigte Zeilen bleiben unverändert.
        member = store.updateMember(existing.member_id, consent);
        store.log('register', member.member_id, 'pending_update');
      } else {
        member = existing;
        store.log('register', member.member_id, 'existing');
      }
      sendConfirmation(member);
      return ok();
    });
  }

  function resend(input) {
    return d.lock(function () {
      var member = null;
      if (input.token !== undefined) {
        if (!isTokenShape(input.token)) return ok(); // verrät nichts
        var rec = store.findToken(sha256Hex(input.token));
        if (rec) member = store.getMember(rec.member_id);
      } else {
        var work = parseEmail(input.email_work, { stripTag: true });
        if (!work.ok || !domainAllowed(work.domain, cfg)) { d.sleep(d.jitter()); return ok(); }
        if (d.cache.incr(addrKey(work.email), 21600) > cfg.mailPerAddressPerDay) return fail('rate_limited');
        member = store.findMemberByEmail(work.email);
      }
      if (!member || member.status === STATUS.ANONYMIZED || member.status === STATUS.EXPIRED || !member.email_work) { d.sleep(d.jitter()); return ok(); }
      var gate = mailGate(member);
      if (gate) return gate;
      sendConfirmation(member);
      store.log('resend', member.member_id, input.token !== undefined ? 'token' : 'email');
      return ok();
    });
  }

  function passInfo(member, handoff) {
    var links = d.provider.getInstallLinks(member.pass_id, member);
    return ok({
      status: member.status === STATUS.INSTALLED ? 'installed' : 'pass_created', handoff: handoff,
      expires_at: member.pass_expires_at || cfg.passExpiresAt,
      member: { first_name: member.first_name, last_name: member.last_name, member_id: member.member_id },
      links: { apple: links.apple, google: links.google }
    });
  }

  function issueHandoff(member) {
    var now = d.now(), token = d.newToken();
    store.addToken({ token_hash: sha256Hex(token), kind: 'handoff', member_id: member.member_id, created_at: iso(now), expires_at: iso(addHours(now, cfg.handoffTtlHours)), used_at: '' });
    return token;
  }

  function confirm(input) {
    if (!isTokenShape(input.token)) return fail('token_invalid');
    return d.lock(function () {
      var now = d.now();
      var rec = store.findToken(sha256Hex(input.token));
      if (!rec || rec.kind !== 'mail') return fail('token_invalid');
      if (rec.used_at) return fail('token_used');
      if (new Date(rec.expires_at).getTime() < now.getTime()) return fail('token_expired');
      var member = store.getMember(rec.member_id);
      if (!member || member.status === STATUS.ANONYMIZED || member.status === STATUS.EXPIRED || !member.email_work) return fail('token_invalid');

      var patch = {};
      if (!member.confirmed_at) { patch.confirmed_at = iso(now); patch.status = STATUS.CONFIRMED; store.log('confirmed', member.member_id, ''); }
      var plat = validPlatform(input.platform);
      if (plat) patch.platform = plat;
      if (Object.keys(patch).length) member = store.updateMember(member.member_id, patch);

      // Karte genau einmal erzeugen. Schlägt der Anbieter fehl, bleibt das Token gültig (Wiederholung möglich).
      if (!member.pass_id) {
        var created = d.provider.createPass(member);
        member = store.updateMember(member.member_id, { pass_provider: d.providerName, pass_id: created.pass_id, pass_expires_at: cfg.passExpiresAt, status: STATUS.PASS_CREATED });
        store.log('pass_created', member.member_id, d.providerName);
      }
      store.markTokenUsed(rec.token_hash, iso(now));
      return passInfo(member, issueHandoff(member));
    });
  }

  function handoffMember(token) {
    if (!isTokenShape(token)) return { err: fail('token_invalid') };
    var rec = store.findToken(sha256Hex(token));
    if (!rec || rec.kind !== 'handoff') return { err: fail('token_invalid') };
    if (new Date(rec.expires_at).getTime() < d.now().getTime()) return { err: fail('token_expired') };
    var m = store.getMember(rec.member_id);
    if (!m || !m.pass_id || m.status === STATUS.ANONYMIZED || m.status === STATUS.EXPIRED) return { err: fail('token_invalid') };
    return { member: m, rec: rec };
  }

  function pass(input) {
    return d.lock(function () {
      var r = handoffMember(input.handoff);
      if (r.err) return r.err;
      var m = r.member, plat = validPlatform(input.platform);
      if (plat && plat !== m.platform) m = store.updateMember(m.member_id, { platform: plat });
      return passInfo(m, input.handoff);
    });
  }

  function installed(input) {
    return d.lock(function () {
      var r = handoffMember(input.handoff);
      if (r.err) return r.err;
      if (r.member.status === STATUS.PASS_CREATED) { store.updateMember(r.member.member_id, { status: STATUS.INSTALLED }); store.log('installed', r.member.member_id, ''); }
      return ok();
    });
  }

  function handle(body) {
    try {
      if (!body || typeof body !== 'object') return fail('validation');
      switch (body.action) {
        case 'register': return register(body);
        case 'resend': return resend(body);
        case 'confirm': return confirm(body);
        case 'pass': return pass(body);
        case 'installed': return installed(body);
        default: return fail('validation');
      }
    } catch (e) {
      var code = e && e.name === 'ProviderError' ? 'provider' : 'server';
      try { store.log('error', '', (e && e.name ? e.name : 'Error') + ':' + (e && e.code ? e.code : '')); } catch (e2) { /* Log darf nie scheitern */ }
      return fail(code);
    }
  }

  return { handle: handle, register: register, resend: resend, confirm: confirm, pass: pass, installed: installed };
}

// ===== SheetStore.js =====
/** Sheet-Speicher. Gleiche Methoden wie der Speicher in den Tests. Aufrufer halten die Sperre (LockService). */
function SheetStore(ss) {
  this.ss = ss;
  this.members = ss.getSheetByName(SHEETS.MEMBERS);
  this.tokens = ss.getSheetByName(SHEETS.TOKENS);
  this.logSheet = ss.getSheetByName(SHEETS.LOG);
}

SheetStore.prototype._lastRow = function (sh) { return sh.getLastRow(); };
SheetStore.prototype._col = function (sh, col) {
  var last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, col, last - 1, 1).getValues().map(function (r) { return r[0]; });
};
SheetStore.prototype._memberAt = function (row) {
  var m = rowToMember(this.members.getRange(row, 1, 1, COLUMNS.length).getValues()[0]);
  m._row = row;
  return m;
};
SheetStore.prototype._rowOfId = function (id) {
  var i = this._col(this.members, 1).indexOf(id);
  return i < 0 ? 0 : i + 2;
};
SheetStore.prototype.findMemberByEmail = function (email) {
  var i = this._col(this.members, COLUMNS.indexOf('email_work') + 1).indexOf(email);
  return i < 0 ? null : this._memberAt(i + 2);
};
SheetStore.prototype.getMember = function (id) {
  var r = this._rowOfId(id);
  return r ? this._memberAt(r) : null;
};
SheetStore.prototype._nextNo = function (cfg) {
  var props = PropertiesService.getScriptProperties();
  var max = 0;
  this._col(this.members, 1).forEach(function (id) { max = Math.max(max, parseMemberNo(id)); });
  var n = Number(props.getProperty('NEXT_MEMBER_NO')) || 0;
  if (n <= max) n = max + 1;
  props.setProperty('NEXT_MEMBER_NO', String(n + 1));
  return n;
};
SheetStore.prototype.createMember = function (partial) {
  var cfg = getConfig();
  var m = {};
  COLUMNS.forEach(function (c) { m[c] = ''; });
  for (var k in partial) m[k] = partial[k];
  m.member_id = formatMemberId(this._nextNo(cfg), cfg.memberIdPrefix);
  var row = this.members.getLastRow() + 1;
  this.members.getRange(row, 1, 1, COLUMNS.length).setValues([memberToRow(m)]);
  m._row = row;
  return m;
};
SheetStore.prototype.updateMember = function (id, patch) {
  var r = this._rowOfId(id);
  if (!r) throw new Error('member_not_found');
  var m = this._memberAt(r);
  for (var k in patch) m[k] = patch[k];
  this.members.getRange(r, 1, 1, COLUMNS.length).setValues([memberToRow(m)]);
  return m;
};
SheetStore.prototype.allMembers = function () {
  var last = this.members.getLastRow();
  if (last < 2) return [];
  return this.members.getRange(2, 1, last - 1, COLUMNS.length).getValues().map(rowToMember);
};
SheetStore.prototype.writeAllMembers = function (list) {
  if (!list.length) return;
  this.members.getRange(2, 1, list.length, COLUMNS.length).setValues(list.map(memberToRow));
};

SheetStore.prototype.addToken = function (t) {
  var row = this.tokens.getLastRow() + 1;
  this.tokens.getRange(row, 1, 1, TOKEN_COLUMNS.length).setValues([tokenToRow(t)]);
};
SheetStore.prototype.findToken = function (hash) {
  var i = this._col(this.tokens, 1).indexOf(hash);
  if (i < 0) return null;
  return rowToToken(this.tokens.getRange(i + 2, 1, 1, TOKEN_COLUMNS.length).getValues()[0]);
};
SheetStore.prototype.markTokenUsed = function (hash, ts) {
  var i = this._col(this.tokens, 1).indexOf(hash);
  if (i >= 0) this.tokens.getRange(i + 2, TOKEN_COLUMNS.indexOf('used_at') + 1).setValue(ts);
};
SheetStore.prototype._allTokens = function () {
  var last = this.tokens.getLastRow();
  if (last < 2) return [];
  return this.tokens.getRange(2, 1, last - 1, TOKEN_COLUMNS.length).getValues().map(rowToToken);
};
SheetStore.prototype.countMailTokensSince = function (memberId, sinceIso) {
  var since = new Date(sinceIso).getTime();
  return this._allTokens().filter(function (t) { return t.kind === 'mail' && t.member_id === memberId && new Date(t.created_at).getTime() >= since; }).length;
};
/** Löscht Token-Zeilen, für die keep(token) false liefert. */
SheetStore.prototype.pruneTokens = function (keep) {
  var all = this._allTokens();
  var kept = all.filter(keep);
  if (kept.length === all.length) return 0;
  var last = this.tokens.getLastRow();
  if (last >= 2) this.tokens.getRange(2, 1, last - 1, TOKEN_COLUMNS.length).clearContent();
  if (kept.length) this.tokens.getRange(2, 1, kept.length, TOKEN_COLUMNS.length).setValues(kept.map(tokenToRow));
  return all.length - kept.length;
};
/** Log: nur Ereignis, member_id und ein Kurzcode. Keine Personendaten. */
SheetStore.prototype.log = function (event, memberId, detail) {
  var row = this.logSheet.getLastRow() + 1;
  this.logSheet.getRange(row, 1, 1, 4).setValues([[isoZurich(new Date()), event, memberId || '', detail || '']]);
};

// ===== Export.js =====
/** Übergabe an Odoo und die neue Loyalty-App, Löschbegehren. Nur im Editor oder über das Menü ausführbar (nicht über die Web-App). */

function isActiveMember_(m) { return m.status !== STATUS.ANONYMIZED && !!m.email_work && !!m.confirmed_at; } // nur bestätigte Adressen

function odooComment_(m) {
  var nl = m.newsletter_optin ? 'Newsletter: ja seit ' + m.newsletter_optin_at + ' (Text ' + m.consent_text_version + ')' : 'Newsletter: nein';
  return 'Quelle: ' + m.source + '; Partner: ' + m.partner + ' ' + m.discount_pct + ' %; Datenschutz: ' + m.privacy_version + '; ' + nl;
}

/** Spalten passend zum Odoo-Kontaktimport: name, email, ref, category_id, comment. Bei Bedarf anpassen. */
function buildOdooRows(members, cfg) {
  var header = ['name', 'email', 'ref', 'category_id', 'comment'];
  var rows = members.filter(isActiveMember_).map(function (m) {
    return [m.first_name + ' ' + m.last_name, m.email_work, m.member_id, cfg.odooTag, odooComment_(m)];
  });
  return { header: header, rows: rows };
}

/** Migrationsliste: private E-Mail, wenn vorhanden, sonst Arbeitsadresse. Newsletter-Einwilligung eigene Spalte. */
function buildMigrationRows(members) {
  var header = ['member_id', 'first_name', 'last_name', 'email', 'email_source', 'email_work', 'newsletter_optin', 'newsletter_optin_at', 'consent_text_version', 'privacy_version', 'pass_id'];
  var rows = members.filter(isActiveMember_).map(function (m) {
    var priv = !!m.email_private;
    return [m.member_id, m.first_name, m.last_name, priv ? m.email_private : m.email_work, priv ? 'private' : 'work', m.email_work, m.newsletter_optin ? 'ja' : 'nein', m.newsletter_optin_at, m.consent_text_version, m.privacy_version, m.pass_id];
  });
  return { header: header, rows: rows };
}

function writeTab_(ss, name, table) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clear();
  var cells = [table.header].concat(table.rows.map(function (r) { return r.map(function (v) { return v == null ? '' : sanitizeCell(v); }); }));
  sh.getRange(1, 1, cells.length, table.header.length).setNumberFormat('@').setValues(cells);
  sh.setFrozenRows(1);
  return sh;
}

function saveCsv_(ss, filename, table) {
  var file = DriveApp.getFileById(ss.getId());
  var parents = file.getParents();
  var folder = parents.hasNext() ? parents.next() : DriveApp.getRootFolder();
  return folder.createFile(filename, toCsv(table.header, table.rows), MimeType.CSV).getUrl();
}

function exportForOdoo() {
  var cfg = getConfig(), ss = getSpreadsheet_(), store = new SheetStore(ss);
  var table = buildOdooRows(store.allMembers(), cfg);
  writeTab_(ss, SHEETS.ODOO, table);
  var url = saveCsv_(ss, 'Odoo_Export_' + ymd(new Date()) + '_CLAUDE.csv', table);
  store.log('export_odoo', '', String(table.rows.length));
  return { rows: table.rows.length, csv: url };
}

function buildMigrationList() {
  var ss = getSpreadsheet_(), store = new SheetStore(ss);
  var table = buildMigrationRows(store.allMembers());
  writeTab_(ss, SHEETS.MIGRATION, table);
  store.log('export_migration', '', String(table.rows.length));
  return { rows: table.rows.length };
}

/** Löschbegehren: Zeile anonymisieren, Karte beim Anbieter löschen, Tokens löschen. Sucht Arbeits- und private Adresse. */
function deleteMember(email) {
  var cfg = getConfig();
  var parsed = parseEmail(email, { stripTag: true });
  if (!parsed.ok) throw new Error('Ungültige E-Mail-Adresse.');
  return withScriptLock_(function () {
    var store = new SheetStore(getSpreadsheet_());
    var raw = str_(email).trim().toLowerCase();
    var hit = store.allMembers().filter(function (m) { return m.email_work === parsed.email || m.email_private === raw; })[0];
    if (!hit) return 'Keine Zeile gefunden.';
    var note = 'deleted on request ' + isoZurich(new Date()).slice(0, 10);
    if (hit.pass_id) {
      try { var prov = getProvider(cfg); prov.deletePass(hit.pass_id); if (prov.manualDelete) note += '; Karte bei PassEntry von Hand löschen (Name oder Nummer ' + hit.member_id + ')'; } catch (e) { note += '; provider expire failed, bitte manuell prüfen'; store.log('error', hit.member_id, 'expire_failed'); }
    }
    var anon = anonymizeMember(hit, new Date(), note);
    store.updateMember(hit.member_id, anon);
    store.pruneTokens(function (t) { return t.member_id !== hit.member_id; });
    store.log('deleted', hit.member_id, '');
    return 'Gelöscht (anonymisiert): ' + hit.member_id + (getProvider(cfg).manualDelete ? '. WICHTIG: Karte im PassEntry-Dashboard von Hand löschen.' : '');
  });
}

function deleteMemberPrompt() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('Löschbegehren', 'E-Mail-Adresse der Person (Arbeits- oder private Adresse):', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  ui.alert(deleteMember(r.getResponseText()));
}

// ===== Setup.js =====
/** Einrichtung. Einmal im Editor ausführen: setup(). Idempotent, kann wiederholt werden. */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('ViCAFE Wallet')
    .addItem('Einrichtung prüfen / reparieren', 'setup')
    .addItem('Konfiguration anzeigen (ohne Schlüssel)', 'mirrorConfig')
    .addSeparator()
    .addItem('Export für Odoo erstellen', 'exportForOdoo')
    .addItem('Migrationsliste erstellen', 'buildMigrationList')
    .addItem('Löschbegehren bearbeiten …', 'deleteMemberPrompt')
    .addSeparator()
    .addItem('Status «abgelaufen» jetzt setzen', 'runRetention')
    .addItem('Karten jetzt löschen …', 'cleanupCardsPrompt')
    .addToUi();
}

function ensureSheet_(ss, name, header) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  if (header && sh.getLastRow() === 0) sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold');
  if (header) sh.setFrozenRows(1);
  return sh;
}

function lockSheet_(sh, description) {
  var me = Session.getEffectiveUser();
  var p = sh.protect().setDescription(description);
  p.addEditor(me);
  p.removeEditors(p.getEditors().filter(function (u) { return u.getEmail() !== me.getEmail(); }));
  if (p.canDomainEdit()) p.setDomainEdit(false);
}

function buildDashboard_(sh) {
  sh.clear();
  var expiry = new Date(getConfig().passExpiresAt);
  expiry = new Date(Utilities.formatDate(expiry, 'Europe/Zurich', 'yyyy/MM/dd'));
  var rows = [
    ['ViCAFE × ' + getConfig().partner + ' Wallet-Pilot', ''],
    ['', ''],
    ['Anmeldungen', '=COUNTA(Members!A2:A)'],
    ['Bestätigt', '=COUNTIF(Members!C2:C,"?*")'],
    ['Karte erstellt', '=COUNTIF(Members!O2:O,"?*")'],
    ['Installiert (aktueller Status)', '=COUNTIF(Members!D2:D,"installed")'],
    ['Newsletter-Quote (von Bestätigten)', '=IFERROR(COUNTIFS(Members!I2:I,TRUE,Members!C2:C,"?*")/B4,0)'],
    ['iOS', '=COUNTIF(Members!N2:N,"ios")'],
    ['Android', '=COUNTIF(Members!N2:N,"android")'],
    ['Desktop (noch nicht aufs Handy gewechselt)', '=COUNTIF(Members!N2:N,"desktop")'],
    ['', ''],
    ['Karten, die noch nicht gelöscht sind', '=COUNTIFS(Members!O2:O,"?*",Members!D2:D,"<>anonymized")'],
    ['Karten laufen ab am', expiry],
    ['Tage seit Ablauf', '=MAX(0,TODAY()-B13)'],
    ['', ''],
    ['Anmeldungen pro Woche (Montag)', 'Anzahl']
  ];
  sh.getRange(1, 1, rows.length, 2).setValues(rows);
  for (var n = 0; n < 12; n++) {
    var r = 17 + n;
    sh.getRange(r, 1).setFormula('=TODAY()-WEEKDAY(TODAY(),2)+1-' + (7 * n)).setNumberFormat('dd.mm.yyyy');
    sh.getRange(r, 2).setFormula('=SUMPRODUCT((LEFT(Members!$B$2:$B,10)>=TEXT(A' + r + ',"yyyy-mm-dd"))*(LEFT(Members!$B$2:$B,10)<TEXT(A' + r + '+7,"yyyy-mm-dd")))');
  }
  sh.getRange('B7').setNumberFormat('0.0%');
  sh.getRange('A1').setFontSize(14).setFontWeight('bold');
  sh.getRange('B13').setNumberFormat('dd.mm.yyyy');
  sh.getRange('A16:B16').setFontWeight('bold');
  sh.setColumnWidth(1, 320);
}

function mirrorConfig() {
  var ss = getSpreadsheet_();
  var sh = ss.getSheetByName(SHEETS.CONFIG) || ss.insertSheet(SHEETS.CONFIG);
  var props = PropertiesService.getScriptProperties().getProperties();
  var cfg = parseConfig(props);
  var rows = [['key', 'value (Geheimnisse sind nie sichtbar)']];
  Object.keys(cfg.raw).sort().forEach(function (k) { if (!SECRET_KEY_RE.test(k)) rows.push([k, String(cfg.raw[k])]); });
  ['PASSENTRY_API_KEY', 'TURNSTILE_SECRET'].forEach(function (k) { rows.push([k, props[k] ? '(gesetzt)' : '(nicht gesetzt)']); });
  rows.push(['ALLOWED_DOMAINS (wirksam)', cfg.allowedDomains.join(', ')]);
  sh.clear();
  sh.getRange(1, 1, rows.length, 2).setNumberFormat('@').setValues(rows);
  sh.getRange(1, 1, 1, 2).setFontWeight('bold');
  sh.setColumnWidth(1, 260); sh.setColumnWidth(2, 420);
}

function installTriggers_() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'runRetention') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('runRetention').timeBased().everyDays(1).atHour(3).create();
}

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var props = PropertiesService.getScriptProperties();
  props.setProperty('SHEET_ID', ss.getId());
  getSalt_();
  var existing = props.getProperties();
  Object.keys(CONFIG_DEFAULTS).forEach(function (k) { if (existing[k] === undefined && !SECRET_KEY_RE.test(k)) props.setProperty(k, CONFIG_DEFAULTS[k]); });

  var members = ensureSheet_(ss, SHEETS.MEMBERS, COLUMNS);
  var textCols = COLUMNS.map(function (c, i) { return i + 1; }).filter(function (i) { return COLUMNS[i - 1] !== 'newsletter_optin' && COLUMNS[i - 1] !== 'discount_pct'; });
  textCols.forEach(function (i) { members.getRange(1, i, members.getMaxRows(), 1).setNumberFormat('@'); });
  var tokens = ensureSheet_(ss, SHEETS.TOKENS, TOKEN_COLUMNS);
  tokens.getRange(1, 1, tokens.getMaxRows(), TOKEN_COLUMNS.length).setNumberFormat('@');
  var log = ensureSheet_(ss, SHEETS.LOG, LOG_COLUMNS);
  log.getRange(1, 1, log.getMaxRows(), 4).setNumberFormat('@');
  buildDashboard_(ss.getSheetByName(SHEETS.DASH) || ss.insertSheet(SHEETS.DASH));
  mirrorConfig();

  if (!tokens.isSheetHidden()) { lockSheet_(tokens, 'Tokens: nur Skript, nie exportieren'); tokens.hideSheet(); }
  var cfgSheet = ss.getSheetByName(SHEETS.CONFIG);
  if (cfgSheet.getProtections(SpreadsheetApp.ProtectionType.SHEET).length === 0) lockSheet_(cfgSheet, 'Config: nur lesbar, Werte kommen aus den Script Properties');
  var order = [SHEETS.DASH, SHEETS.MEMBERS, SHEETS.LOG, SHEETS.CONFIG];
  order.forEach(function (n, i) { ss.setActiveSheet(ss.getSheetByName(n)); ss.moveActiveSheet(i + 1); });
  var def = ss.getSheetByName('Tabellenblatt1') || ss.getSheetByName('Sheet1');
  if (def && def.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(def);
  installTriggers_();

  var missing = [];
  if (!parseConfig(props.getProperties()).mockProvider) ['PASSENTRY_API_KEY', 'PASSENTRY_TEMPLATE_ID'].forEach(function (k) { if (!props.getProperty(k)) missing.push(k); });
  var msg = 'Einrichtung fertig. Testmodus: ' + getConfig().testMode + '. Erlaubte Domains: ' + getConfig().allowedDomains.join(', ') + (missing.length ? '. FEHLT: ' + missing.join(', ') : '');
  Logger.log(msg);
  return msg;
}

/** Täglicher Lauf (Trigger 03:00): setzt Karten nach PASS_EXPIRES_AT im Sheet auf «expired». Löscht nichts. */
function runRetention() {
  var cfg = getConfig();
  return withScriptLock_(function () {
    var store = new SheetStore(getSpreadsheet_());
    var plan = planRetention(store.allMembers(), new Date(), cfg);
    var s = plan.stats;
    if (s.expired) store.writeAllMembers(plan.members);
    var cut = addHours(new Date(), -24 * 7).getTime();
    var purged = store.pruneTokens(function (t) { return new Date(t.expires_at).getTime() > cut; });
    store.log('retention', '', 'expired=' + s.expired + ' tokens=' + purged);
    return s;
  });
}

/** Menü «Karten jetzt löschen»: Berechtigung, Trockenlauf mit Anzahl, Bestätigung, Ausführung. */
function cleanupCardsPrompt() {
  var ui = SpreadsheetApp.getUi();
  var cfg = getConfig();
  var who = '';
  try { who = Session.getActiveUser().getEmail(); } catch (e) { who = ''; }
  if (!isCleanupAllowed(who, cfg)) {
    ui.alert('Nicht erlaubt', 'Diese Funktion dürfen nur die in DELETE_ALLOWED_EMAILS eingetragenen Personen ausführen.', ui.ButtonSet.OK);
    return;
  }
  var plan = planCardCleanup(new SheetStore(getSpreadsheet_()).allMembers());
  if (plan.cards === 0 && plan.anonymize === 0) { ui.alert('Nichts zu löschen', 'Es gibt keine Karten und keine offenen Zeilen.', ui.ButtonSet.OK); return; }
  var msg = 'Trockenlauf (noch nichts passiert):\n\n'
    + '• Karten, die beim Anbieter gelöscht werden: ' + plan.cards + '\n'
    + '• Zeilen, die anonymisiert werden: ' + plan.anonymize + '\n'
    + '• Zeilen mit migrated_at (bleiben, nur Karte wird gelöscht): ' + plan.kept + '\n\n'
    + 'Das ist nicht umkehrbar. Wirklich löschen?';
  if (ui.alert('Karten jetzt löschen', msg, ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  var r = cleanupCards_(who);
  ui.alert('Ergebnis', 'Karten gelöscht: ' + r.cardsDeleted + '\nZeilen anonymisiert: ' + r.anonymized + '\nZeilen behalten (migriert): ' + r.kept + '\nFehlgeschlagen: ' + r.failed
    + (r.remaining ? '\n\nNoch offen: ' + r.remaining + '. Bitte «Karten jetzt löschen» nochmals ausführen.' : '')
    + (r.failed ? '\n\nFehlgeschlagene Zeilen bleiben unverändert. Bitte nochmals ausführen und das Log prüfen.' : '')
    + (r.manualDelete ? '\n\nWICHTIG: Beim Formular-Betrieb müssen die Karten im PassEntry-Dashboard von Hand gelöscht werden.' : ''), ui.ButtonSet.OK);
}

function cleanupCards_(who) {
  var cfg = getConfig();
  return withScriptLock_(function () {
    var store = new SheetStore(getSpreadsheet_());
    var res = runCardCleanup(store.allMembers(), {
      provider: getProvider(cfg), now: function () { return new Date(); }, sleep: function (ms) { Utilities.sleep(ms); },
      budgetMs: 4.5 * 60 * 1000, pauseMs: 150
    });
    store.writeAllMembers(res.members);
    store.pruneTokens(function (t) { return !res.doneIds[t.member_id]; });
    var s = res.stats;
    store.log('cleanup', '', 'cards=' + s.cardsDeleted + ' anonymized=' + s.anonymized + ' kept=' + s.kept + ' failed=' + s.failed + ' remaining=' + s.remaining + ' by=' + (who ? 'authorized' : 'unknown'));
    return s;
  });
}

// ===== Code.js =====
/** Einstiegspunkte der Web-App (JSON-API) und Verdrahtung mit den echten Google-Diensten. */

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  // ping weckt das Script auf (Kaltstart). Antwort enthält nichts Internes.
  return json_({ ok: true, pong: !!(e && e.parameter && e.parameter.a === 'ping') });
}

function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents ? String(e.postData.contents) : '';
    if (!raw || raw.length > 8192) return json_({ ok: false, error: 'validation' });
    var body;
    try { body = JSON.parse(raw); } catch (err) { return json_({ ok: false, error: 'validation' }); }
    return json_(buildService_().handle(body));
  } catch (err) {
    return json_({ ok: false, error: 'server' });
  }
}

function withScriptLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function getSpreadsheet_() {
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}

function getSalt_() {
  var props = PropertiesService.getScriptProperties();
  var s = props.getProperty('HASH_SALT');
  if (!s) { s = newToken(); props.setProperty('HASH_SALT', s); }
  return s;
}

function cacheIncr_(key, ttlSec) {
  var c = CacheService.getScriptCache();
  var n = Number(c.get(key) || 0) + 1;
  c.put(key, String(n), ttlSec);
  return n;
}

/** Tageszähler gesendeter Mails (Script Properties, weil CacheService höchstens 6 Stunden hält). */
var counters_ = {
  mailsToday: function (day) { return Number(PropertiesService.getScriptProperties().getProperty('MAILS_' + day) || 0); },
  addMail: function (day) {
    var p = PropertiesService.getScriptProperties();
    var all = p.getProperties();
    Object.keys(all).forEach(function (k) { if (/^MAILS_\d{8}$/.test(k) && k !== 'MAILS_' + day) p.deleteProperty(k); });
    p.setProperty('MAILS_' + day, String(Number(all['MAILS_' + day] || 0) + 1));
  }
};

function turnstileVerify_(token) {
  var secret = PropertiesService.getScriptProperties().getProperty('TURNSTILE_SECRET');
  if (!secret || !token) return false;
  try {
    var res = UrlFetchApp.fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'post', payload: { secret: secret, response: token }, muteHttpExceptions: true });
    return !!JSON.parse(res.getContentText()).success;
  } catch (e) { return false; }
}

function buildService_() {
  var cfg = getConfig();
  return createService({
    cfg: cfg,
    store: new SheetStore(getSpreadsheet_()),
    sendMail: function (msg, to) { sendMailReal(msg, to, cfg); },
    provider: getProvider(cfg),
    providerName: providerKind_(cfg),
    now: function () { return new Date(); },
    lock: withScriptLock_,
    cache: { incr: cacheIncr_ },
    counters: counters_,
    quota: function () { return MailApp.getRemainingDailyQuota(); },
    sleep: function (ms) { Utilities.sleep(ms); },
    jitter: function () { return 400 + Math.floor(Math.random() * 500); },
    salt: getSalt_(),
    newToken: newToken,
    turnstile: turnstileVerify_
  });
}
