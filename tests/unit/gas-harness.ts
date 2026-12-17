/* Lädt die Apps-Script-Dateien in eine Node-VM mit Attrappen für die Google-Dienste. */
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const FILES = ['Config', 'Lib', 'Mail', 'Providers', 'Retention', 'Service', 'SheetStore', 'Export', 'Setup', 'Code'];

function zurichIso(d: Date): string {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Zurich', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  const local = Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!, +p.second!);
  const off = Math.round((local - Math.floor(d.getTime() / 1000) * 1000) / 60000);
  const sign = off >= 0 ? '+' : '-';
  const a = Math.abs(off);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}

export function loadGas(): any {
  const Utilities = {
    formatDate: (d: Date) => zurichIso(d),
    computeDigest: (_alg: unknown, s: string) => Array.from(crypto.createHash('sha256').update(s, 'utf8').digest()).map((b) => (b > 127 ? b - 256 : b)),
    getUuid: () => crypto.randomUUID(),
    sleep: () => undefined,
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    Charset: { UTF_8: 'UTF_8' },
  };
  const ctx = vm.createContext({ console, Utilities });
  for (const f of FILES) {
    const file = path.resolve(__dirname, '../../apps-script', `${f}.js`);
    vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
  }
  return ctx;
}

/** Speicher mit denselben Methoden wie SheetStore. */
export class MemoryStore {
  members: any[] = [];
  tokens: any[] = [];
  logs: any[] = [];
  n = 0;
  constructor(private g: any) {}
  findMemberByEmail(e: string) { const m = this.members.find((x) => x.email_work === e); return m ? { ...m } : null; }
  getMember(id: string) { const m = this.members.find((x) => x.member_id === id); return m ? { ...m } : null; }
  createMember(p: any) { const m = { ...p, member_id: this.g.formatMemberId(++this.n, 'PTN-') }; this.members.push(m); return { ...m }; }
  updateMember(id: string, patch: any) { const m = this.members.find((x) => x.member_id === id); Object.assign(m, patch); return { ...m }; }
  allMembers() { return this.members.map((m) => ({ ...m })); }
  addToken(t: any) { this.tokens.push({ ...t }); }
  findToken(h: string) { const t = this.tokens.find((x) => x.token_hash === h); return t ? { ...t } : null; }
  markTokenUsed(h: string, ts: string) { this.tokens.find((x) => x.token_hash === h).used_at = ts; }
  countMailTokensSince(id: string, since: string) { return this.tokens.filter((t) => t.kind === 'mail' && t.member_id === id && new Date(t.created_at) >= new Date(since)).length; }
  log(event: string, member_id: string, detail: string) { this.logs.push({ event, member_id, detail }); }
}

export interface Rig { g: any; svc: any; store: MemoryStore; mails: Array<{ to: string; msg: any }>; now: { t: Date }; cfg: any; provider: any; fail: { provider: boolean } }

export function makeRig(props: Record<string, string> = {}): Rig {
  const g = loadGas();
  const cfg = g.parseConfig({ SITE_URL: 'https://wallet.example', ...props });
  const store = new MemoryStore(g);
  const mails: Rig['mails'] = [];
  const now = { t: new Date('2026-12-20T10:00:00Z') };
  const fail = { provider: false };
  const provider = new g.MockProvider(cfg);
  const baseCreate = provider.createPass.bind(provider);
  provider.createPass = (m: any) => { if (fail.provider) throw new g.ProviderError('down'); return baseCreate(m); };
  const cache = new Map<string, number>();
  const mailDay = new Map<string, number>();
  const svc = g.createService({
    cfg, store, provider, providerName: 'mock',
    sendMail: (msg: any, to: string) => mails.push({ to, msg }),
    now: () => new Date(now.t), lock: (fn: () => any) => fn(),
    cache: { incr: (k: string) => { const n = (cache.get(k) ?? 0) + 1; cache.set(k, n); return n; } },
    counters: { mailsToday: (d: string) => mailDay.get(d) ?? 0, addMail: (d: string) => mailDay.set(d, (mailDay.get(d) ?? 0) + 1) },
    quota: () => 1500, sleep: () => undefined, jitter: () => 0, salt: 'test-salt',
    newToken: g.newToken, turnstile: () => true,
  });
  return { g, svc, store, mails, now, cfg, provider, fail };
}

export const regInput = (over: Record<string, unknown> = {}) => ({
  action: 'register', first_name: 'Anna', last_name: 'Muster', email_work: 'Anna.Muster@Partner.Example', email_private: '', newsletter: false,
  locale: 'de', website: '', elapsed_ms: 5000, privacy_version: '2026-12-17', consent_text_version: 'nl-2026-12-17', ...over,
});

export const tokenFromMail = (r: Rig, i = -1): string => {
  const m = r.mails.at(i)!;
  return /[?&]t=([a-f0-9]{64})/.exec(m.msg.text)![1]!;
};
