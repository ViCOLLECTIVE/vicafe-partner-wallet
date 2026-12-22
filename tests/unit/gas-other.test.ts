import { describe, expect, it } from 'vitest';
import { loadGas } from './gas-harness';

const g = loadGas();
const cfg = g.parseConfig({});
const mem = (o: Record<string, unknown>) => ({ member_id: 'PTN-000001', status: 'pass_created', created_at: '2026-12-20T11:00:00+01:00', confirmed_at: '2026-12-20T11:05:00+01:00', first_name: 'Anna', last_name: 'Muster', email_work: 'anna@partner.example', email_private: 'anna@example.com', newsletter_optin: true, newsletter_optin_at: '2026-12-20T11:00:00+01:00', pass_id: 'p1', pass_provider: 'mock', locale: 'de', platform: 'ios', partner: 'Partner', discount_pct: 20, source: 'pilot-2027', privacy_version: '2026-12-17', consent_text_version: 'nl-2026-12-17', migrated_at: '', notes: '', ...o });

describe('Mail', () => {
  const m = g.buildConfirmMail({ firstName: 'Anna <script>', link: 'https://wallet.example/karte/?t=abc', locale: 'de', ttlHours: 48, contactEmail: 'info@vicollective.ch' });
  it('Betreff laut Auftrag', () => expect(m.subject).toBe('Deine ViCAFE-Karte für Partner-Mitarbeitende'));
  it('ein Button, kein Tracking-Pixel, keine Bilder', () => {
    expect((m.html.match(/<a /g) || []).length).toBe(1);
    expect(m.html).not.toMatch(/<img|<script|<link|url\(/i);
  });
  it('escaped Namen und enthält Text-Fallback mit Link', () => {
    expect(m.html).not.toContain('<script>');
    expect(m.html).toContain('&lt;script&gt;');
    expect(m.text).toContain('https://wallet.example/karte/?t=abc');
    expect(m.text).toContain('48 Stunden');
  });
  it('Englisch', () => {
    const e = g.buildConfirmMail({ firstName: 'Anna', link: 'x', locale: 'en', ttlHours: 48, contactEmail: 'i@x.ch' });
    expect(e.subject).toBe('Your ViCAFE card for Partner employees');
  });
});

describe('Aufbewahrung', () => {
  const rc = g.parseConfig({ PASS_EXPIRES_AT: '2027-03-31T23:59:00+02:00' });
  const run = (members: any[], at: string) => g.planRetention(members, new Date(at), rc);

  it('Standard-Ablauf ist der 31.03.2027', () => {
    expect(g.parseConfig({}).passExpiresAt).toBe('2027-03-31T23:59:00+02:00');
  });
  it('vor dem Ablauf passiert nichts', () => {
    expect(run([mem({})], '2027-03-31T10:00:00Z').members[0].status).toBe('pass_created');
  });
  it('nach PASS_EXPIRES_AT nur Status expired, nichts wird gelöscht', () => {
    const r = run([mem({}), mem({ member_id: 'PTN-000002', status: 'installed' }), mem({ member_id: 'PTN-000003', status: 'pending', created_at: '2027-03-25T10:00:00+01:00' })], '2027-04-01T10:00:00Z');
    expect(r.members.map((m: any) => m.status)).toEqual(['expired', 'expired', 'pending']);
    expect(r.stats).toEqual({ expired: 2 });
    expect(r.members[0].email_work).toBe('anna@partner.example');
    expect(r.members[0].pass_id).toBe('p1');
  });
  it('keine automatische Anonymisierung, auch Jahre später nicht (weder bestätigt noch unbestätigt)', () => {
    const r = run([mem({ status: 'expired' }), mem({ member_id: 'PTN-000002', status: 'pending', created_at: '2026-01-01T10:00:00+01:00' })], '2030-01-01T10:00:00Z');
    expect(r.members.map((m: any) => m.status)).toEqual(['expired', 'pending']);
    expect(r.members[0].first_name).toBe('Anna');
  });
});

describe('Karten jetzt löschen', () => {
  const clean = (members: any[], provider: any, extra: any = {}) => {
    let t = Date.parse('2027-04-05T10:00:00Z');
    return g.runCardCleanup(members, { provider, now: () => new Date(t), sleep: (ms: number) => { t += ms; }, budgetMs: 1000, pauseMs: 0, ...extra });
  };
  const prov = (failOn: string[] = []) => { const deleted: string[] = []; return { deleted, deletePass: (id: string) => { if (failOn.includes(id)) throw new Error('x'); deleted.push(id); } }; };
  const sample = () => [
    mem({ status: 'expired' }),
    mem({ member_id: 'PTN-000002', pass_id: 'p2', status: 'expired', migrated_at: '2027-02-01T08:00:00+01:00' }),
    mem({ member_id: 'PTN-000003', pass_id: '', status: 'pending', confirmed_at: '' }),
    mem({ member_id: 'PTN-000004', pass_id: '', status: 'anonymized', first_name: '' }),
  ];

  it('Trockenlauf zählt Karten, Zeilen und migrierte Zeilen', () => {
    expect(g.planCardCleanup(sample())).toEqual({ cards: 2, anonymize: 2, kept: 1 });
  });
  it('löscht alle Karten, anonymisiert ausser migrated_at; migrierte Zeile behält Daten, verliert nur die Karte', () => {
    const p = prov();
    const r = clean(sample(), p);
    expect(p.deleted).toEqual(['p1', 'p2']);
    const [a, b, c] = r.members;
    expect(a.status).toBe('anonymized');
    for (const k of ['first_name', 'last_name', 'email_work', 'email_private', 'pass_id']) expect(a[k]).toBe('');
    expect(a.member_id).toBe('PTN-000001');
    expect(b.status).toBe('expired'); expect(b.email_work).toBe('anna@partner.example'); expect(b.pass_id).toBe(''); expect(b.notes).toContain('card deleted');
    expect(c.status).toBe('anonymized');
    expect(r.stats).toMatchObject({ cardsDeleted: 2, anonymized: 2, kept: 1, failed: 0, remaining: 0 });
  });
  it('zweiter Lauf ändert nichts mehr', () => {
    const first = clean(sample(), prov()).members;
    const p = prov();
    const r = clean(first, p);
    expect(p.deleted).toEqual([]);
    expect(r.stats).toMatchObject({ cardsDeleted: 0, anonymized: 0, kept: 0 });
  });
  it('Fehler beim Anbieter: Zeile bleibt unverändert, Lauf geht weiter', () => {
    const r = clean([mem({}), mem({ member_id: 'PTN-000002', pass_id: 'p2' })], prov(['p1']));
    expect(r.members[0].status).toBe('pass_created');
    expect(r.members[0].first_name).toBe('Anna');
    expect(r.members[1].status).toBe('anonymized');
    expect(r.stats).toMatchObject({ failed: 1, cardsDeleted: 1, anonymized: 1 });
  });
  it('Zeitbudget: stoppt sauber, Rest wird gemeldet', () => {
    const r = clean([mem({}), mem({ member_id: 'PTN-000002', pass_id: 'p2' }), mem({ member_id: 'PTN-000003', pass_id: 'p3' })], prov(), { pauseMs: 600 });
    expect(r.stats.anonymized + r.stats.remaining).toBe(3);
    expect(r.stats.remaining).toBeGreaterThan(0);
    expect(r.members.filter((m: any) => m.status === 'pass_created').length).toBe(r.stats.remaining);
  });
  it('Formular-Betrieb meldet manuelles Löschen', () => {
    expect(clean([mem({})], { manualDelete: true, deletePass() {} }).stats.manualDelete).toBe(true);
  });
  it('nur eingetragene Adressen dürfen löschen, leere Liste = niemand', () => {
    const c = g.parseConfig({ DELETE_ALLOWED_EMAILS: 'A@vicollective.ch, b@vicollective.ch' });
    expect(g.isCleanupAllowed('a@vicollective.ch', c)).toBe(true);
    expect(g.isCleanupAllowed('x@vicollective.ch', c)).toBe(false);
    expect(g.isCleanupAllowed('', c)).toBe(false);
    expect(g.isCleanupAllowed('a@vicollective.ch', g.parseConfig({}))).toBe(false);
  });
});

describe('Übergabe', () => {
  it('Odoo-Spalten und Tag', () => {
    const t = g.buildOdooRows([mem({}), mem({ status: 'anonymized', email_work: '' })], cfg);
    expect(t.header).toEqual(['name', 'email', 'ref', 'category_id', 'comment']);
    expect(t.rows).toHaveLength(1);
    expect(t.rows[0].slice(0, 4)).toEqual(['Anna Muster', 'anna@partner.example', 'PTN-000001', 'Partner Pilot']);
    expect(t.rows[0][4]).toContain('Newsletter: ja seit 2026-12-20T11:00:00+01:00');
  });
  it('Exporte enthalten nur bestätigte Adressen', () => {
    const pending = mem({ status: 'pending', confirmed_at: '' });
    expect(g.buildOdooRows([pending], cfg).rows).toHaveLength(0);
    expect(g.buildMigrationRows([pending]).rows).toHaveLength(0);
  });
  it('Migrationsliste: privat vor Arbeitsadresse, Newsletter eigene Spalte', () => {
    const t = g.buildMigrationRows([mem({}), mem({ member_id: 'PTN-000002', email_private: '' })]);
    expect(t.rows[0][3]).toBe('anna@example.com');
    expect(t.rows[0][4]).toBe('private');
    expect(t.rows[1][3]).toBe('anna@partner.example');
    expect(t.rows[1][4]).toBe('work');
    expect(t.header).toContain('newsletter_optin');
  });
});

describe('Provider-Vertrag (Mock)', () => {
  it('createPass ist pro Person stabil, Links vorhanden', () => {
    const p = new g.MockProvider(g.parseConfig({ SITE_URL: 'https://x.ch' }));
    const a = p.createPass({ member_id: 'PTN-000009' });
    expect(a.pass_id).toBe(p.createPass({ member_id: 'PTN-000009' }).pass_id);
    const l = p.getInstallLinks(a.pass_id);
    expect(l.apple).toMatch(/^https:\/\//);
    expect(l.google).toMatch(/^https:\/\//);
    expect(() => p.expirePass(a.pass_id)).not.toThrow();
  });
  it('PassEntry ohne Vorlagen-ID wirft statt still zu scheitern', () => {
    const p = g.getProvider(g.parseConfig({ MOCK_PROVIDER: 'false' }));
    expect(() => p.createPass({})).toThrow(/TEMPLATE_ID/);
  });
});
