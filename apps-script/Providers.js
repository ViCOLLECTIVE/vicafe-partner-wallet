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
