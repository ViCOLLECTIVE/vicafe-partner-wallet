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
    providerName: cfg.mockProvider ? 'mock' : 'passentry',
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
