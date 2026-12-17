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
