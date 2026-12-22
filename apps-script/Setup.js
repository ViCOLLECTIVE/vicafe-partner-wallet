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
