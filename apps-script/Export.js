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

/** Löschbegehren: Zeile anonymisieren, Karte beim Anbieter ablaufen lassen, Tokens löschen. Sucht Arbeits- und private Adresse. */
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
      try { var prov = getProvider(cfg); prov.expirePass(hit.pass_id); if (prov.erasePass) prov.erasePass(hit.pass_id); if (prov.manualDelete) note += '; Karte bei PassEntry von Hand löschen (Name oder Nummer ' + hit.member_id + ')'; } catch (e) { note += '; provider expire failed, bitte manuell prüfen'; store.log('error', hit.member_id, 'expire_failed'); }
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
