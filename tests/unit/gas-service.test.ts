import { describe, expect, it } from 'vitest';
import { makeRig, regInput, tokenFromMail, type Rig } from './gas-harness';

const confirmIn = (r: Rig, token: string, platform = 'ios') => r.svc.handle({ action: 'confirm', token, platform });

describe('Anmeldung', () => {
  it('legt eine pending-Zeile an, sendet eine Mail, speichert nur den Token-Hash', () => {
    const r = makeRig();
    expect(r.svc.handle(regInput())).toEqual({ ok: true });
    expect(r.store.members).toHaveLength(1);
    const m = r.store.members[0];
    expect(m).toMatchObject({ member_id: 'PTN-000001', status: 'pending', email_work: 'anna.muster@partner.example', first_name: 'Anna', partner: 'Partner', discount_pct: 20, source: 'pilot-2027', locale: 'de' });
    expect(m.created_at).toBe('2026-12-20T11:00:00+01:00');
    expect(r.mails).toHaveLength(1);
    expect(r.mails[0]!.to).toBe('anna.muster@partner.example');
    const token = tokenFromMail(r);
    expect(r.store.tokens).toHaveLength(1);
    expect(r.store.tokens[0].token_hash).toBe(r.g.sha256Hex(token));
    expect(JSON.stringify(r.store.tokens)).not.toContain(token);
    expect(r.store.tokens[0].expires_at).toBe('2026-12-22T11:00:00+01:00'); // 48 h
  });

  it('Newsletter nur mit Häkchen, mit Zeitstempel und Textversion', () => {
    const r = makeRig();
    r.svc.handle(regInput({ newsletter: true }));
    expect(r.store.members[0]).toMatchObject({ newsletter_optin: true, newsletter_optin_at: '2026-12-20T11:00:00+01:00', consent_text_version: 'nl-2026-12-17', privacy_version: '2026-12-17' });
    const r2 = makeRig();
    r2.svc.handle(regInput());
    expect(r2.store.members[0]).toMatchObject({ newsletter_optin: false, newsletter_optin_at: '' });
  });

  it('lehnt fremde Domains ab, ohne Zeile und Mail', () => {
    const r = makeRig();
    expect(r.svc.handle(regInput({ email_work: 'anna@gmail.com' }))).toEqual({ ok: false, error: 'domain_not_allowed' });
    expect(r.store.members).toHaveLength(0);
    expect(r.mails).toHaveLength(0);
  });

  it('Testmodus lässt vicollective.ch zu, Produktivbetrieb nicht', () => {
    const t = makeRig({ TEST_MODE: 'true' });
    expect(t.svc.handle(regInput({ email_work: 'test@vicollective.ch' })).ok).toBe(true);
    const p = makeRig({ TEST_MODE: 'false' });
    expect(p.svc.handle(regInput({ email_work: 'test@vicollective.ch' })).error).toBe('domain_not_allowed');
  });

  it('Validierung meldet Felder', () => {
    const r = makeRig();
    const res = r.svc.handle(regInput({ first_name: '', last_name: '12', email_work: 'kaputt', email_private: 'x' }));
    expect(res).toEqual({ ok: false, error: 'validation', fields: { first_name: 'required', last_name: 'required', email_work: 'format', email_private: 'format' } });
  });

  it('private Adresse darf nicht auf der Erlaubnisliste liegen', () => {
    const r = makeRig();
    expect(r.svc.handle(regInput({ email_private: 'anna@partner.example' }))).toMatchObject({ ok: false, error: 'validation', fields: { email_private: 'same' } });
  });

  it('Honeypot und zu schnelles Absenden: stillschweigend ok, nichts passiert', () => {
    const r = makeRig();
    expect(r.svc.handle(regInput({ website: 'http://spam' }))).toEqual({ ok: true });
    expect(r.svc.handle(regInput({ elapsed_ms: 300 }))).toEqual({ ok: true });
    expect(r.svc.handle(regInput({ elapsed_ms: undefined }))).toEqual({ ok: true });
    expect(r.store.members).toHaveLength(0);
    expect(r.mails).toHaveLength(0);
  });

  it('+tag und Grossschreibung zählen als dieselbe Adresse: eine Zeile', () => {
    const r = makeRig();
    r.svc.handle(regInput({ email_work: 'anna.muster@partner.example' }));
    r.svc.handle(regInput({ email_work: 'ANNA.MUSTER+kaffee@partner.example' }));
    expect(r.store.members).toHaveLength(1);
    expect(r.mails).toHaveLength(2);
  });

  it('verrät nicht, ob die Adresse existiert: gleiche Antwort für neu und bekannt', () => {
    const r = makeRig();
    const first = r.svc.handle(regInput());
    const second = r.svc.handle(regInput());
    expect(second).toEqual(first);
    const unknown = r.svc.resend({ email_work: 'niemand@partner.example' });
    const known = r.svc.resend({ email_work: 'anna.muster@partner.example' });
    expect(unknown).toEqual(known);
  });

  it('pending: letzte Eingabe gilt. Bestätigte Zeile bleibt unverändert', () => {
    const r = makeRig();
    r.svc.handle(regInput({ first_name: 'Ana' }));
    r.svc.handle(regInput({ first_name: 'Anna' }));
    expect(r.store.members[0].first_name).toBe('Anna');
    confirmIn(r, tokenFromMail(r));
    r.svc.handle(regInput({ first_name: 'Hacker' }));
    expect(r.store.members[0].first_name).toBe('Anna');
  });

  it('Formel-Injection im Namen bleibt unschädlich beim Speichern in der Zeile', () => {
    const r = makeRig();
    r.svc.handle(regInput({ first_name: '=HYPERLINK("http://x")' }));
    const row = r.g.memberToRow(r.store.members[0]);
    expect(row[r.g.COLUMNS.indexOf('first_name')].startsWith("'=")).toBe(true);
  });

  it('höchstens 3 Mails pro Adresse', () => {
    const r = makeRig();
    expect(r.svc.handle(regInput()).ok).toBe(true);
    expect(r.svc.handle(regInput()).ok).toBe(true);
    expect(r.svc.handle(regInput()).ok).toBe(true);
    expect(r.svc.handle(regInput())).toEqual({ ok: false, error: 'rate_limited' });
    expect(r.mails).toHaveLength(3);
  });

  it('globales Tageslimit und Mail-Kontingent bremsen', () => {
    const r = makeRig({ MAIL_GLOBAL_PER_DAY: '2' });
    r.svc.handle(regInput({ email_work: 'a1@partner.example' }));
    r.svc.handle(regInput({ email_work: 'a2@partner.example' }));
    expect(r.svc.handle(regInput({ email_work: 'a3@partner.example' })).error).toBe('rate_limited');
    expect(r.mails).toHaveLength(2);
  });

  it('Burst-Schutz pro Minute', () => {
    const r = makeRig({ BURST_PER_MINUTE: '3' });
    const res = [1, 2, 3, 4, 5].map((i) => r.svc.handle(regInput({ email_work: `u${i}@partner.example` })));
    expect(res.map((x: any) => x.ok)).toEqual([true, true, true, false, false]);
  });

  it('Mitgliedsnummern laufen fortlaufend ohne Doppelte', () => {
    const r = makeRig();
    for (let i = 1; i <= 5; i++) r.svc.handle(regInput({ email_work: `p${i}@partner.example` }));
    expect(r.store.members.map((m) => m.member_id)).toEqual(['PTN-000001', 'PTN-000002', 'PTN-000003', 'PTN-000004', 'PTN-000005']);
  });
});

describe('Bestätigung und Karte', () => {
  const setup = () => { const r = makeRig(); r.svc.handle(regInput({ newsletter: true })); return r; };

  it('Klick auf den Link: confirmed → pass_created, Karte und Installationslinks', () => {
    const r = setup();
    const res = confirmIn(r, tokenFromMail(r), 'android');
    expect(res).toMatchObject({ ok: true, status: 'pass_created', expires_at: '2027-03-31T23:59:00+02:00', member: { first_name: 'Anna', last_name: 'Muster', member_id: 'PTN-000001' } });
    expect(res.links.apple).toContain('mock-PTN-000001');
    expect(res.links.google).toContain('mock-PTN-000001');
    expect(res.handoff).toMatch(/^[a-f0-9]{64}$/);
    expect(r.store.members[0]).toMatchObject({ status: 'pass_created', confirmed_at: '2026-12-20T11:00:00+01:00', platform: 'android', pass_provider: 'mock', pass_id: 'mock-PTN-000001', pass_expires_at: '2027-03-31T23:59:00+02:00' });
  });

  it('Link nochmals öffnen (z. B. erst in der Mail-App, dann in Safari) zeigt dieselbe Karte, erzeugt keine zweite', () => {
    const r = setup();
    const t = tokenFromMail(r);
    const first = confirmIn(r, t) as any;
    const second = confirmIn(r, t) as any;
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(second.links).toEqual(first.links);
    expect(second.handoff).toMatch(/^[a-f0-9]{64}$/);
    expect(r.store.members.length).toBe(1);
    expect(r.store.members[0].pass_id).toBe('mock-PTN-000001');
  });

  it('nach 48 Stunden → token_expired, unbekannt → token_invalid, Müll → token_invalid', () => {
    const r = setup();
    const t = tokenFromMail(r);
    r.now.t = new Date('2026-12-22T10:00:01Z');
    expect(confirmIn(r, t)).toEqual({ ok: false, error: 'token_expired' });
    expect(confirmIn(r, 'a'.repeat(64))).toEqual({ ok: false, error: 'token_invalid' });
    expect(confirmIn(r, 'nope')).toEqual({ ok: false, error: 'token_invalid' });
  });

  it('nie zwei Karten für dieselbe Person (zwei Links, ein pass_id)', () => {
    const r = setup();
    r.svc.handle(regInput());
    const [t1, t2] = [tokenFromMail(r, 0), tokenFromMail(r, 1)];
    const a = confirmIn(r, t1), b = confirmIn(r, t2);
    expect(a.ok && b.ok).toBe(true);
    expect(Object.keys(r.provider.created)).toHaveLength(1);
    expect(r.store.logs.filter((l) => l.event === 'pass_created')).toHaveLength(1);
  });

  it('Anbieter-Fehler: Token bleibt gültig, Wiederholung klappt', () => {
    const r = setup();
    const t = tokenFromMail(r);
    r.fail.provider = true;
    expect(confirmIn(r, t)).toEqual({ ok: false, error: 'provider' });
    expect(r.store.members[0].status).toBe('confirmed');
    r.fail.provider = false;
    expect(confirmIn(r, t).ok).toBe(true);
    expect(r.store.members[0].status).toBe('pass_created');
  });

  it('Handoff: mehrfach nutzbar, aktualisiert die Plattform, 48 h gültig', () => {
    const r = setup();
    const { handoff } = confirmIn(r, tokenFromMail(r), 'desktop');
    expect(r.store.members[0].platform).toBe('desktop');
    const p1 = r.svc.handle({ action: 'pass', handoff, platform: 'ios' });
    const p2 = r.svc.handle({ action: 'pass', handoff, platform: 'ios' });
    expect(p1.ok && p2.ok).toBe(true);
    expect(r.store.members[0].platform).toBe('ios');
    r.now.t = new Date('2026-12-22T10:00:01Z');
    expect(r.svc.handle({ action: 'pass', handoff })).toEqual({ ok: false, error: 'token_expired' });
  });

  it('Mail-Token taugt nicht als Handoff und umgekehrt', () => {
    const r = setup();
    const mailTok = tokenFromMail(r);
    expect(r.svc.handle({ action: 'pass', handoff: mailTok }).error).toBe('token_invalid');
    const { handoff } = confirmIn(r, mailTok);
    expect(confirmIn(r, handoff).error).toBe('token_invalid');
  });

  it('installed setzt den Status, Folgeaufruf zeigt «installed»', () => {
    const r = setup();
    const { handoff } = confirmIn(r, tokenFromMail(r));
    expect(r.svc.handle({ action: 'installed', handoff })).toEqual({ ok: true });
    expect(r.store.members[0].status).toBe('installed');
    expect(r.svc.handle({ action: 'pass', handoff }).status).toBe('installed');
  });

  it('abgelaufener Link: neuer Link per Token ohne Neueingabe', () => {
    const r = setup();
    const t = tokenFromMail(r);
    confirmIn(r, t);
    expect(r.svc.handle({ action: 'resend', token: t })).toEqual({ ok: true });
    expect(r.mails).toHaveLength(2);
    expect(r.mails[1]!.to).toBe('anna.muster@partner.example');
    const again = confirmIn(r, tokenFromMail(r));
    expect(again.ok).toBe(true); // bestehende Karte, keine zweite
    expect(Object.keys(r.provider.created)).toHaveLength(1);
  });

  it('resend ohne Treffer sendet nichts und antwortet gleich', () => {
    const r = makeRig();
    expect(r.svc.handle({ action: 'resend', token: 'f'.repeat(64) })).toEqual({ ok: true });
    expect(r.svc.handle({ action: 'resend', email_work: 'x@gmail.com' })).toEqual({ ok: true });
    expect(r.mails).toHaveLength(0);
  });

  it('anonymisierte oder abgelaufene Mitglieder bekommen keine Karte mehr', () => {
    const r = setup();
    const t = tokenFromMail(r);
    r.store.members[0].status = 'expired';
    expect(confirmIn(r, t).error).toBe('token_invalid');
  });

  it('unbekannte Aktion und Müll', () => {
    const r = makeRig();
    expect(r.svc.handle({ action: 'drop table' }).error).toBe('validation');
    expect(r.svc.handle(null).error).toBe('validation');
    expect(r.svc.handle('x').error).toBe('validation');
  });

  it('Logs enthalten keine Personendaten', () => {
    const r = setup();
    confirmIn(r, tokenFromMail(r));
    const dump = JSON.stringify(r.store.logs);
    for (const pii of ['Anna', 'Muster', 'partner.example', '@']) expect(dump).not.toContain(pii);
  });
});
