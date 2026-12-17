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
  const rc = g.parseConfig({ PASS_EXPIRES_AT: '2027-06-30T23:59:00+02:00' });
  const run = (members: any[], at: string) => g.planRetention(members, new Date(at), rc);

  it('vor dem Ablauf passiert nichts', () => {
    const r = run([mem({})], '2027-06-30T10:00:00Z');
    expect(r.members[0].status).toBe('pass_created');
  });
  it('nach PASS_EXPIRES_AT → expired', () => {
    const r = run([mem({}), mem({ member_id: 'PTN-000002', status: 'installed' }), mem({ member_id: 'PTN-000003', status: 'pending', created_at: '2027-06-25T10:00:00+02:00' })], '2027-07-01T10:00:00Z');
    expect(r.members.map((m: any) => m.status)).toEqual(['expired', 'expired', 'pending']);
    expect(r.stats.expired).toBe(2);
  });
  it('12 Monate danach anonymisiert, Statistikfelder bleiben, Personendaten weg', () => {
    const r = run([mem({ status: 'expired' })], '2028-07-01T10:00:00Z');
    const m = r.members[0];
    expect(m.status).toBe('anonymized');
    for (const c of ['first_name', 'last_name', 'email_work', 'email_private', 'pass_id', 'newsletter_optin_at']) expect(m[c]).toBe('');
    expect(m.member_id).toBe('PTN-000001');
    expect(m.platform).toBe('ios');
    expect(r.stats.anonymized).toBe(1);
  });
  it('migrated_at schützt vor Anonymisierung', () => {
    const r = run([mem({ status: 'expired', migrated_at: '2027-01-04T08:00:00+01:00' })], '2028-07-01T10:00:00Z');
    expect(r.members[0].status).toBe('expired');
    expect(r.members[0].email_work).toBe('anna@partner.example');
  });
  it('nie bestätigte Anmeldungen werden nach 30 Tagen anonymisiert', () => {
    const r = run([mem({ status: 'pending', created_at: '2026-11-01T10:00:00+01:00' }), mem({ member_id: 'PTN-000002', status: 'pending', created_at: '2026-12-10T10:00:00+01:00' })], '2026-12-20T10:00:00Z');
    expect(r.members.map((m: any) => m.status)).toEqual(['anonymized', 'pending']);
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
