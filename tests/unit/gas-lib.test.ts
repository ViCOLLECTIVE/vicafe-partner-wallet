import { describe, expect, it } from 'vitest';
import { loadGas } from './gas-harness';

const g = loadGas();

describe('E-Mail-Normalisierung', () => {
  it('trimmt, schreibt klein und entfernt +tag nur mit stripTag', () => {
    expect(g.parseEmail('  Anna.Muster+kaffee@PARTNER.EXAMPLE ', { stripTag: true })).toMatchObject({ ok: true, email: 'anna.muster@partner.example', domain: 'partner.example' });
    expect(g.parseEmail('anna+x@gmail.com', {}).email).toBe('anna+x@gmail.com');
  });
  it('lehnt Ungültiges ab', () => {
    for (const bad of ['', 'anna', 'anna@', '@partner.example', 'a@b', 'a b@partner.example', 'änna@partner.example', 'a..b@partner.example', 'a@@partner.example', '+tag@partner.example', 'a@-partner.example'])
      expect(g.parseEmail(bad, { stripTag: true }).ok, bad).toBe(false);
  });
  it('hängende Punkte in der Domain werden entfernt', () => {
    expect(g.parseEmail('anna@partner.example.', {}).email).toBe('anna@partner.example');
  });
});

describe('Domain-Erlaubnisliste', () => {
  it('Produktiv: nur partner.example', () => {
    const cfg = g.parseConfig({});
    expect(g.domainAllowed('partner.example', cfg)).toBe(true);
    expect(g.domainAllowed('vicollective.ch', cfg)).toBe(false);
    expect(g.domainAllowed('evil-partner.example', cfg)).toBe(false);
    expect(g.domainAllowed('mail.partner.example', cfg)).toBe(false);
  });
  it('Testmodus ergänzt vicollective.ch', () => {
    const cfg = g.parseConfig({ TEST_MODE: 'true' });
    expect(g.domainAllowed('vicollective.ch', cfg)).toBe(true);
  });
  it('Subdomains nur wenn ausdrücklich erlaubt, und nur echte Subdomains', () => {
    const cfg = g.parseConfig({ ALLOW_SUBDOMAINS: 'true' });
    expect(g.domainAllowed('mail.partner.example', cfg)).toBe(true);
    expect(g.domainAllowed('notpartner.example', cfg)).toBe(false);
  });
  it('ALLOWED_DOMAINS ist konfigurierbar', () => {
    expect(g.parseConfig({ ALLOWED_DOMAINS: 'a.ch, B.ch' }).allowedDomains).toEqual(['a.ch', 'b.ch']);
  });
});

describe('Namen', () => {
  it('bereinigt und prüft', () => {
    expect(g.parseName('  Anna   Maria ')).toBe('Anna Maria');
    expect(g.parseName('Zoë-Łukasz')).toBe('Zoë-Łukasz');
    expect(g.parseName('<b>x</b>')).toBe('b x /b');
    expect(g.parseName('')).toBeNull();
    expect(g.parseName('1234')).toBeNull();
    expect(g.parseName('a'.repeat(61))).toBeNull();
  });
});

describe('Formel-Injection', () => {
  it('neutralisiert =, +, -, @, Tab und führende Leerzeichen davor', () => {
    for (const v of ['=1+1', '+1', '-1', '@SUM(A1)', '\t=1', '  =HYPERLINK("x")']) expect(g.sanitizeCell(v)).toBe("'" + v);
  });
  it('lässt normale Werte und Nicht-Strings in Ruhe', () => {
    expect(g.sanitizeCell('Anna')).toBe('Anna');
    expect(g.sanitizeCell(20)).toBe(20);
    expect(g.sanitizeCell(true)).toBe(true);
    expect(g.sanitizeCell('a=b')).toBe('a=b');
  });
  it('Zeilenbau schützt alle Textfelder', () => {
    const row = g.memberToRow({ member_id: 'PTN-000001', first_name: '=cmd()', last_name: '@x', notes: '-1', newsletter_optin: true });
    expect(row[g.COLUMNS.indexOf('first_name')]).toBe("'=cmd()");
    expect(row[g.COLUMNS.indexOf('last_name')]).toBe("'@x");
    expect(row[g.COLUMNS.indexOf('notes')]).toBe("'-1");
    expect(row[g.COLUMNS.indexOf('newsletter_optin')]).toBe(true);
  });
  it('CSV schützt und maskiert', () => {
    expect(g.toCsv(['a', 'b'], [['=1', 'x,"y"']])).toBe('a,b\r\n\'=1,"x,""y"""\r\n');
  });
});

describe('Zeilenbau', () => {
  it('Spaltenreihenfolge entspricht der Spezifikation', () => {
    expect(g.COLUMNS.join(',')).toBe('member_id,created_at,confirmed_at,status,first_name,last_name,email_work,email_private,newsletter_optin,newsletter_optin_at,privacy_version,consent_text_version,locale,platform,pass_provider,pass_id,pass_expires_at,partner,discount_pct,source,migrated_at,notes');
  });
  it('Zeile ↔ Member ist umkehrbar', () => {
    const m = { member_id: 'PTN-000007', first_name: 'A', newsletter_optin: true, discount_pct: 20 };
    const back = g.rowToMember(g.memberToRow(m));
    expect(back.member_id).toBe('PTN-000007');
    expect(back.newsletter_optin).toBe(true);
    expect(back.discount_pct).toBe(20);
  });
  it('Member-IDs ab PTN-000001', () => {
    expect(g.formatMemberId(1, 'PTN-')).toBe('PTN-000001');
    expect(g.formatMemberId(1234567, 'PTN-')).toBe('PTN-1234567');
    expect(g.parseMemberNo('PTN-000042')).toBe(42);
  });
});

describe('Token und Zeit', () => {
  it('256 Bit, hex, einmalig', () => {
    const set = new Set<string>();
    for (let i = 0; i < 200; i++) { const t = g.newToken(); expect(g.isTokenShape(t)).toBe(true); set.add(t); }
    expect(set.size).toBe(200);
  });
  it('Hash ist SHA-256 und nicht das Token selbst', () => {
    const t = g.newToken();
    expect(g.sha256Hex(t)).toMatch(/^[a-f0-9]{64}$/);
    expect(g.sha256Hex(t)).not.toBe(t);
    expect(g.sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
  it('ISO 8601 mit Zeitzone (Winter +01:00, Sommer +02:00)', () => {
    expect(g.isoZurich(new Date('2026-12-20T10:00:00Z'))).toBe('2026-12-20T11:00:00+01:00');
    expect(g.isoZurich(new Date('2027-06-30T21:59:00Z'))).toBe('2027-06-30T23:59:00+02:00');
  });
});
