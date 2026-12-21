import { describe, it, expect } from 'vitest';
import { loadGas } from './gas-harness';

type Call = { method: string; path: string; body: any };

function rig(props: Record<string, string> = {}, script: Array<(c: Call) => any> = []) {
  const g = loadGas();
  const cfg = g.parseConfig({ MOCK_PROVIDER: 'false', PASSENTRY_TEMPLATE_ID: 'tpl123', PASSENTRY_API_KEY: 'k', PASS_EXPIRES_AT: '2027-06-30T23:59:00+02:00', ...props });
  const calls: any[] = [];
  const sleeps: number[] = [];
  const http = (method: string, path: string, body: any) => {
    const c = { method, path, body };
    calls.push(c);
    const h = script.shift();
    if (!h) throw new Error('unerwarteter Aufruf ' + method + ' ' + path);
    return h(c);
  };
  const p = new g.PassEntryProvider(cfg, http);
  p.sleep = (ms: number) => sleeps.push(ms);
  return { g, p, calls, sleeps };
}
const member = { member_id: 'PTN-000007', first_name: 'Anna', last_name: 'Muster', email_work: 'anna@partner.example' };
const res = (code: number, json: any = null, headers: any = {}) => ({ code, json, headers });

describe('PassEntryProvider', () => {
  it('legt Karte mit extId, Ablauf in UTC und Feldwerten an, nach vorheriger Suche', () => {
    const { p, calls } = rig({}, [() => res(404, { errors: ['nf'] }), () => res(201, { data: { id: 'uuid-1', attributes: {} } })]);
    expect(p.createPass(member)).toEqual({ pass_id: 'uuid-1' });
    expect(calls[0].method).toBe('GET');
    expect(calls[0].path).toBe('/api/v1/passes/PTN-000007');
    expect(calls[1].method).toBe('POST');
    expect(calls[1].path).toBe('/api/v1/passes?passTemplate=tpl123&extId=PTN-000007');
    expect(calls[1].body.pass.expiresAt).toBe('2027-06-30T21:59:00.000Z');
    expect(calls[1].body.pass.first_name).toEqual({ value: 'Anna' });
    expect(calls[1].body.pass.last_name).toEqual({ value: 'Muster' });
    expect(calls[1].body.pass.barcode).toBeUndefined();
    expect(JSON.stringify(calls[1].body)).not.toContain('anna@partner.example'); // keine E-Mail auf der Karte
  });

  it('Wiederholung: vorhandene Karte wird wiederverwendet, keine zweite angelegt', () => {
    const { p, calls } = rig({}, [() => res(200, { data: { id: 'uuid-1' } })]);
    expect(p.createPass(member)).toEqual({ pass_id: 'uuid-1' });
    expect(calls).toHaveLength(1);
  });

  it('Feldzuordnung konfigurierbar, ungültige Einträge werden ignoriert, QR optional', () => {
    const map = JSON.stringify({ full_name: 'name', member_id: 'nr', valid_until: 'bis', discount: 'angebot', first_name: 'bad id!' });
    const { p, calls } = rig({ PASSENTRY_FIELD_MAP: map, PASSENTRY_BARCODE: 'true' }, [() => res(404), () => res(200, { data: { id: 'u' } })]);
    p.createPass(member);
    const pass = calls[1].body.pass;
    expect(pass.name).toEqual({ value: 'Anna Muster' });
    expect(pass.nr).toEqual({ value: 'PTN-000007' });
    expect(pass.bis).toEqual({ value: '30.06.2027' });
    expect(pass.angebot).toEqual({ value: 'Partner 20 %' });
    expect(pass.first_name).toBeUndefined();
    expect(pass['bad id!']).toBeUndefined();
    expect(pass.barcode).toEqual({ enabled: true, type: 'qr', source: 'custom', value: 'PTN-000007', displayText: false });
  });

  it('429 wird mit Backoff wiederholt, dann klarer Fehler', () => {
    const a = rig({}, [() => res(404), () => res(429, null, { 'x-rate-limit-retry-after': '1' }), () => res(201, { data: { id: 'u' } })]);
    expect(a.p.createPass(member)).toEqual({ pass_id: 'u' });
    expect(a.sleeps).toHaveLength(1);
    expect(a.sleeps[0]).toBeGreaterThanOrEqual(1000);
    const b = rig({}, [() => res(404), () => res(429), () => res(429), () => res(429)]);
    expect(() => b.p.createPass(member)).toThrow(/HTTP 429/);
  });

  it('401 und fehlendes Template liefern ProviderError ohne Schlüssel im Text', () => {
    const a = rig({}, [() => res(401, { errors: ['Access denied'] })]);
    try { a.p.createPass(member); throw new Error('sollte werfen'); } catch (e: any) { expect(e.code).toBe('provider_auth'); expect(e.message).not.toContain('Bearer'); }
    const b = rig({ PASSENTRY_TEMPLATE_ID: '' }, []);
    expect(() => b.p.createPass(member)).toThrow(/TEMPLATE_ID/);
  });

  it('paralleles Anlegen (400/409) greift auf die vorhandene Karte zurück', () => {
    const { p } = rig({}, [() => res(404), () => res(409, { errors: ['extId taken'] }), () => res(200, { data: { id: 'uuid-9' } })]);
    expect(p.createPass(member)).toEqual({ pass_id: 'uuid-9' });
  });

  it('Installationslink = gehostete Seite, nur https', () => {
    const ok = rig({}, [() => res(200, { data: { id: 'u', attributes: { downloadUrl: 'https://download.passentry.com/x' } } })]);
    expect(ok.p.getInstallLinks('u')).toEqual({ apple: 'https://download.passentry.com/x', google: 'https://download.passentry.com/x' });
    const bad = rig({}, [() => res(200, { data: { id: 'u', attributes: { downloadUrl: 'http://evil' } } })]);
    expect(() => bad.p.getInstallLinks('u')).toThrow();
  });

  it('expirePass deaktiviert, erasePass nullifiziert, 404 ist kein Fehler', () => {
    const { p, calls } = rig({}, [() => res(200), () => res(202), () => res(404)]);
    p.expirePass('u'); p.erasePass('u'); p.erasePass('gone');
    expect(calls[0]).toMatchObject({ method: 'PATCH', path: '/api/v1/passes/u', body: { passAction: 'deactivate' } });
    expect(calls[1]).toMatchObject({ method: 'POST', path: '/api/v1/passes/u/nullify' });
  });

  it('getProvider wählt Mock oder PassEntry nach MOCK_PROVIDER', () => {
    const g = loadGas();
    expect(g.getProvider(g.parseConfig({ MOCK_PROVIDER: 'true' })).constructor.name).toBe('MockProvider');
    expect(g.getProvider(g.parseConfig({ MOCK_PROVIDER: 'false' })).constructor.name).toBe('PassEntryProvider');
  });
});

describe('PassEntryFormProvider (Pass forms)', () => {
  const mk = (props: Record<string, string> = {}) => {
    const g = loadGas();
    const cfg = g.parseConfig({ PASS_PROVIDER: 'passentry_form', PASSENTRY_FORM_URL: 'https://form.passentry.com/partner-pilot', ...props });
    return { g, cfg, p: g.getProvider(cfg) };
  };
  const m = { member_id: 'PTN-000007', first_name: 'Zoë', last_name: "O'Brien & Sohn", email_work: 'x@partner.example' };

  it('PASS_PROVIDER wählt die Betriebsart, MOCK_PROVIDER gilt als Rückfall', () => {
    const g = loadGas();
    expect(g.getProvider(g.parseConfig({ PASS_PROVIDER: 'passentry_form' })).constructor.name).toBe('PassEntryFormProvider');
    expect(g.getProvider(g.parseConfig({ PASS_PROVIDER: 'mock', MOCK_PROVIDER: 'false' })).constructor.name).toBe('MockProvider');
    expect(g.getProvider(g.parseConfig({ MOCK_PROVIDER: 'true' })).constructor.name).toBe('MockProvider');
    expect(g.getProvider(g.parseConfig({ MOCK_PROVIDER: 'false' })).constructor.name).toBe('PassEntryProvider');
  });

  it('baut die Formular-Adresse mit URL-kodierten Werten und Gruppen-Tag, ohne E-Mail', () => {
    const { p } = mk();
    expect(p.createPass(m)).toEqual({ pass_id: 'form:PTN-000007' });
    const url = new URL(p.getInstallLinks('form:PTN-000007', m).apple);
    expect(url.origin + url.pathname).toBe('https://form.passentry.com/partner-pilot');
    expect(url.searchParams.get('first_name')).toBe('Zoë');
    expect(url.searchParams.get('last_name')).toBe("O'Brien & Sohn");
    expect(url.searchParams.get('member_id')).toBe('PTN-000007');
    expect(url.searchParams.get('groupTag')).toBe('pilot-2027');
    expect(url.toString()).not.toContain('partner.example');
    expect(p.getInstallLinks('x', m).google).toBe(p.getInstallLinks('x', m).apple);
  });

  it('Parameternamen konfigurierbar, ungültige Adresse oder Tags werden abgewiesen', () => {
    const { p } = mk({ PASSENTRY_FORM_PARAMS: '{"first_name":"vorname","last_name":"nachname","member_id":"nr"}', PASSENTRY_GROUP_TAG: 'Bad Tag!' });
    const url = new URL(p.getInstallLinks('x', m).apple);
    expect(url.searchParams.get('vorname')).toBe('Zoë');
    expect(url.searchParams.get('nr')).toBe('PTN-000007');
    expect(url.searchParams.get('groupTag')).toBeNull();
    expect(() => mk({ PASSENTRY_FORM_URL: 'http://evil.example/x' }).p.createPass(m)).toThrow(/PASSENTRY_FORM_URL/);
    expect(() => mk({ PASSENTRY_FORM_URL: '' }).p.createPass(m)).toThrow();
  });
});
