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
