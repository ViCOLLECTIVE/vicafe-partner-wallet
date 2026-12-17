/** Aufbewahrung: Karten nach PASS_EXPIRES_AT auf «expired», Zeilen 12 Monate danach anonymisieren (ausser migrated_at gesetzt). */

function anonymizeMember(m, now, note) {
  var out = {};
  for (var k in m) out[k] = m[k];
  PII_COLUMNS.forEach(function (c) { out[c] = ''; });
  out.status = STATUS.ANONYMIZED;
  out.notes = note || 'anonymized ' + isoZurich(now).slice(0, 10);
  return out;
}

/** Reine Planung. members: Liste von Member-Objekten. Gibt neue Liste plus Zähler zurück. */
function planRetention(members, now, cfg) {
  var expiresAt = new Date(cfg.passExpiresAt);
  var anonAfter = addMonths(expiresAt, cfg.retentionMonths);
  var pendingCut = addHours(now, -24 * cfg.pendingRetentionDays);
  var stats = { expired: 0, anonymized: 0, pendingDropped: 0 };
  var out = members.map(function (m) {
    if (m.status === STATUS.ANONYMIZED) return m;
    if (m.migrated_at) return m; // in die neue App übernommen: nicht anfassen
    if (m.status === STATUS.PENDING && new Date(m.created_at).getTime() < pendingCut.getTime()) { stats.pendingDropped++; return anonymizeMember(m, now, 'pending expired ' + isoZurich(now).slice(0, 10)); }
    if (now.getTime() > anonAfter.getTime()) { stats.anonymized++; return anonymizeMember(m, now); }
    if (now.getTime() > expiresAt.getTime() && (m.status === STATUS.CONFIRMED || m.status === STATUS.PASS_CREATED || m.status === STATUS.INSTALLED)) {
      stats.expired++; var c = {}; for (var k in m) c[k] = m[k]; c.status = STATUS.EXPIRED; return c;
    }
    return m;
  });
  return { members: out, stats: stats };
}
