// Erzeugt Screenshots aller Zustände gegen Preview-Build + Mock-API. Aufruf: node dev/screenshots.mjs <outdir>
import { chromium, devices } from 'playwright';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] ?? 'docs/screenshots';
mkdirSync(out, { recursive: true });
const SITE = 'http://localhost:4173', API = 'http://localhost:8787';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const profiles = {
  mobile: { ...devices['iPhone 13'], deviceScaleFactor: 2 },
  android: { ...devices['Pixel 7'], deviceScaleFactor: 2 },
  se: { viewport: { width: 375, height: 553 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: devices['iPhone 13'].userAgent },
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
};
async function shot(page, name) { await page.waitForTimeout(1100); await page.screenshot({ path: `${out}/${name}.png`, fullPage: false }); }
async function fill(page, vals) {
  for (const [id, v] of Object.entries(vals)) await page.fill(`#${id}`, v);
}
for (const [pname, prof] of Object.entries(profiles)) {
  const ctx = await browser.newContext({ ...prof, locale: 'de-CH' });
  const page = await ctx.newPage();
  await fetch(`${API}/__dev/reset`);
  const base = `${SITE}/`;
  await page.goto(base); await shot(page, `${pname}-01-form-leer`);
  if (pname === 'se') {
    const h = await page.evaluate(() => ({ doc: document.documentElement.scrollHeight, win: innerHeight, form: document.querySelector('#submit').getBoundingClientRect().bottom }));
    console.log('SE Höhe', JSON.stringify(h));
  }
  if (pname === 'android') {
    await fill(page, { first: 'Anna', last: 'Muster', email: 'anna.muster', private: 'anna@example.com' });
    await page.click('#newsletter'); await shot(page, `${pname}-02-form-chip`);
    await page.click('#chip');
    await fill(page, { first: 'A', last: ' ' }); await page.fill('#first', ''); await page.focus('#private'); await page.focus('#first'); await page.focus('#last'); await page.focus('#email');
    await shot(page, `${pname}-03-form-fehler`);
  } else if (pname === 'mobile' || pname === 'desktop') {
    await fill(page, { first: 'Anna', last: 'Muster', email: 'anna.muster@partner.example', private: 'anna@example.com' });
    await page.click('#newsletter'); await page.focus('#private'); await shot(page, `${pname}-02-form-gefuellt`);
    await page.fill('#email', 'anna.muster'); await page.focus('#private'); await page.focus('#email'); await shot(page, `${pname}-03-form-chip`);
    await page.fill('#email', 'anna@gmail.com'); await page.focus('#private'); await shot(page, `${pname}-04-form-domain-fehler`);
    await page.fill('#email', 'anna.muster@partner.example');
    await page.click('#submit'); await page.waitForTimeout(300); await shot(page, `${pname}-05-form-laedt`);
    await page.waitForSelector('#view-sent:not([hidden])'); await shot(page, `${pname}-06-postfach`);
    await page.waitForTimeout(1500); await shot(page, `${pname}-06b-postfach-wartezeit`);
    const mails = await (await fetch(`${API}/__dev/outbox`)).json();
    const link = mails.at(-1).url;
    const p2 = await ctx.newPage(); await p2.goto(link); await p2.waitForSelector('#view-ready:not([hidden])'); await shot(p2, `${pname}-07-karte-bereit`);
    await p2.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await shot(p2, `${pname}-08-karte-unten`);
    await p2.click("#lang"); await p2.evaluate(() => window.scrollTo(0, 0)); await shot(p2, `${pname}-09-karte-en`); await p2.evaluate(() => localStorage.removeItem("vv-lang"));
    await p2.close();
  }
  if (pname === 'mobile' || pname === 'desktop' || pname === 'android') {
    for (const [tk, label] of [['expired', 'link-abgelaufen'], ['used', 'link-benutzt'], ['invalid', 'link-ungueltig'], ['netfail', 'netzwerkfehler'], ['installed', 'karte-installiert']]) {
      if (pname === 'android' && tk !== 'installed' && tk !== 'expired') continue;
      const p = await ctx.newPage(); await p.goto(`${SITE}/karte/?t=${tk}`); await p.waitForSelector('#view-loading[hidden], #view-ready:not([hidden]), #view-error:not([hidden])', { state: 'attached' }); await p.waitForTimeout(300); await shot(p, `${pname}-10-${label}`); await p.close();
    }
    const p = await ctx.newPage(); await p.goto(`${SITE}/karte/?t=slow`); await p.waitForTimeout(500); await shot(p, `${pname}-11-karte-skeleton`); await p.close();
    const s = await ctx.newPage(); await s.goto(`${SITE}/standorte/`); await shot(s, `${pname}-12-standorte`); await s.close();
  }
  await ctx.close();
}
// In-App-Browser (Instagram, iOS)
{
  const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2, userAgent: devices['iPhone 13'].userAgent.replace('Safari/', '') + ' Instagram 300.0', locale: 'de-CH' });
  const p = await ctx.newPage(); await p.goto(`${SITE}/karte/?t=demo`); await shot(p, 'mobile-13-inapp-browser'); await ctx.close();
}
// Android-Erfolg
{
  const ctx = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 2, locale: 'de-CH' });
  const p = await ctx.newPage(); await p.goto(`${SITE}/karte/?t=demo`); await p.waitForSelector('#view-ready:not([hidden])'); await shot(p, 'android-07-karte-bereit'); await ctx.close();
}
await browser.close();
