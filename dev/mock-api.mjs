// Lokaler Mock des Apps-Script-API. Gleiches JSON-Protokoll, nur im Speicher. Keine echten Mails oder Karten.
// Start: node dev/mock-api.mjs   (Port 8787, SITE_URL für Mail-Links)
import http from 'node:http';
import crypto from 'node:crypto';

const PORT = Number(process.env.PORT ?? 8787);
const SITE = process.env.SITE_URL ?? 'http://localhost:4173';
const ALLOWED = (process.env.ALLOWED_DOMAINS ?? 'partner.example').split(',').map((s) => s.trim());
const EXPIRES = '2027-03-31T23:59:00+02:00';

const members = new Map(); // email -> member
const tokens = new Map(); // token -> {email, kind, exp, used}
const outbox = [];
let counter = 0;

const rnd = () => crypto.randomBytes(24).toString('base64url');
const send = (res, body, status = 200) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(body));
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (error, extra = {}) => ({ ok: false, error, ...extra });
const norm = (e) => String(e ?? '').trim().toLowerCase().replace(/\+[^@]*@/, '@');

function passInfo(m, handoff, status) {
  const id = m.id;
  return {
    ok: true, status, handoff, expires_at: EXPIRES,
    member: { first_name: m.first, last_name: m.last, member_id: m.id },
    links: { apple: `http://localhost:${PORT}/__mock/pass/${id}.pkpass`, google: `https://pay.google.com/gp/v/save/MOCK-${id}` },
  };
}
function issue(email, kind, ttlH) {
  const token = rnd();
  tokens.set(token, { email, kind, exp: Date.now() + ttlH * 3600e3, used: false });
  return token;
}
function mail(email) {
  const token = issue(email, 'mail', 48);
  outbox.push({ to: email, token, url: `${SITE}/karte/?t=${token}` });
}

const SPECIAL = { // feste Tokens für UI-Zustände und Tests
  expired: () => fail('token_expired'),
  used: () => fail('token_used'),
  invalid: () => fail('token_invalid'),
};
const demo = { first: 'Anna', last: 'Muster', id: 'PTN-000042' };

async function handle(req, res, url) {
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type' }); return res.end(); }
  if (url.pathname === '/__dev/outbox') return send(res, outbox);
  if (url.pathname === '/__dev/reset') { members.clear(); tokens.clear(); outbox.length = 0; counter = 0; return send(res, { ok: true }); }
  if (url.pathname.startsWith('/__mock/pass/')) { res.writeHead(200, { 'Content-Type': 'application/vnd.apple.pkpass' }); return res.end('MOCK'); }
  if (req.method === 'GET') return send(res, { ok: true, pong: true });

  let raw = '';
  for await (const c of req) raw += c;
  let body;
  try { body = JSON.parse(raw); } catch { return send(res, fail('validation')); }

  switch (body.action) {
    case 'register': {
      const email = norm(body.email_work);
      if (email.startsWith('slow@')) await sleep(2500);
      if (email.startsWith('offline@')) return req.socket.destroy();
      const fields = {};
      if (!String(body.first_name ?? '').trim()) fields.first_name = 'required';
      if (!String(body.last_name ?? '').trim()) fields.last_name = 'required';
      if (!/^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(email)) fields.email_work = 'format';
      if (Object.keys(fields).length) return send(res, fail('validation', { fields }));
      if (!ALLOWED.includes(email.split('@')[1])) return send(res, fail('domain_not_allowed'));
      if (email.startsWith('rate@')) return send(res, fail('rate_limited'));
      if (body.website) return send(res, { ok: true }); // Honeypot: stillschweigend
      let m = members.get(email);
      if (!m) { m = { id: `PTN-${String(++counter).padStart(6, '0')}`, first: body.first_name.trim(), last: body.last_name.trim(), status: 'pending' }; members.set(email, m); }
      mail(email);
      return send(res, { ok: true }); // verrät nicht, ob die Adresse schon bekannt war
    }
    case 'resend': {
      let email = body.email_work ? norm(body.email_work) : tokens.get(body.token)?.email;
      if (body.token && SPECIAL[body.token]) email = 'anna.muster@partner.example';
      if (email && email.startsWith('rate@')) return send(res, fail('rate_limited'));
      if (email && members.has(email)) mail(email);
      else if (body.token === 'expired' || body.token === 'used') outbox.push({ to: 'anna.muster@partner.example', token: 'demo', url: `${SITE}/karte/?t=demo` });
      return send(res, { ok: true });
    }
    case 'confirm': {
      const tk = String(body.token ?? '');
      if (tk === 'slow') await sleep(3000);
      if (tk === 'netfail') return req.socket.destroy();
      if (SPECIAL[tk]) return send(res, SPECIAL[tk]());
      if (tk === 'installed') return send(res, passInfo(demo, 'h-installed', 'installed'));
      if (tk === 'demo' || tk === 'slow') return send(res, passInfo(demo, 'h-demo', 'pass_created'));
      const row = tokens.get(tk);
      if (!row || row.kind !== 'mail') return send(res, fail('token_invalid'));
      if (row.used) return send(res, fail('token_used'));
      if (row.exp < Date.now()) return send(res, fail('token_expired'));
      row.used = true;
      const m = members.get(row.email);
      m.status = 'pass_created';
      const h = issue(row.email, 'handoff', 48);
      return send(res, passInfo(m, h, 'pass_created'));
    }
    case 'pass': {
      const h = String(body.handoff ?? '');
      if (h === 'h-demo') return send(res, passInfo(demo, h, 'pass_created'));
      if (h === 'h-installed') return send(res, passInfo(demo, h, 'installed'));
      const row = tokens.get(h);
      if (!row || row.kind !== 'handoff') return send(res, fail('token_invalid'));
      if (row.exp < Date.now()) return send(res, fail('token_expired'));
      const m = members.get(row.email);
      return send(res, passInfo(m, h, m.status === 'installed' ? 'installed' : 'pass_created'));
    }
    case 'installed': {
      const row = tokens.get(String(body.handoff ?? ''));
      if (row) members.get(row.email).status = 'installed';
      return send(res, { ok: true });
    }
    default: return send(res, fail('validation'));
  }
}

http.createServer((req, res) => {
  handle(req, res, new URL(req.url, 'http://x')).catch(() => send(res, fail('server'), 500));
}).listen(PORT, () => console.log(`mock api on :${PORT} (erlaubt: ${ALLOWED.join(', ')})`));
