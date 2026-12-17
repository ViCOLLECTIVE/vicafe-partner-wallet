/**
 * WalletProvider (Schnittstelle, JS hat keine Interfaces, daher als Vertrag):
 *   createPass(member)      → { pass_id }            idempotent pro member_id, nie zwei Karten für dieselbe Person
 *   getInstallLinks(pass_id)→ { apple, google }      URLs zum Hinzufügen
 *   expirePass(pass_id)     → void                   Karte beim Anbieter ablaufen lassen
 * Fehler: ProviderError werfen. Neue Anbieter (PassKit, Passcreator) = neue Klasse mit denselben drei Methoden.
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
PassEntryProvider.prototype.fieldValues_ = function (member) {
  var cfg = this.cfg;
  var src = {
    first_name: member.first_name, last_name: member.last_name,
    full_name: (member.first_name + ' ' + member.last_name).trim(),
    member_id: member.member_id,
    valid_until: ddmmyyyy_(member.pass_expires_at || cfg.passExpiresAt),
    discount: cfg.partner + ' ' + cfg.discountPct + ' %',
    partner: cfg.partner
  };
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

/** DSGVO-Löschung: entfernt die dynamischen Daten (Name usw.) bei PassEntry. Nicht umkehrbar, zählt für die Abrechnung. */
PassEntryProvider.prototype.erasePass = function (passId) {
  var res = this.call_('POST', '/api/v1/passes/' + encodeURIComponent(passId) + '/nullify', null);
  if (res.code !== 200 && res.code !== 202 && res.code !== 404) throw this.fail_(res, 'Löschen');
};

MockProvider.prototype.erasePass = function () { /* nichts zu tun */ };

function getProvider(cfg) { return cfg.mockProvider ? new MockProvider(cfg) : new PassEntryProvider(cfg); }
