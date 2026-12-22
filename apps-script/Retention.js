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
