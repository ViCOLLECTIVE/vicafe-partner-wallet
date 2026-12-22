import { test, expect } from '@playwright/test';
import { fillForm, mailLinkFor, uniqueEmail } from './helpers';

test.describe('Anmeldung bis Karte', () => {
  test('Happy Path: Formular → Postfach → Link → Karte bereit', async ({ page, context }, info) => {
    const email = uniqueEmail('anna.muster');
    await page.goto('/');
    await expect(page.locator('#h-form')).toBeVisible();
    await fillForm(page, { first: 'Anna', last: 'Muster', email, priv: 'anna@example.com' });
    await expect(page.locator('#newsletter')).not.toBeChecked(); // nie vorausgewählt
    await page.locator('#submit').click();
    await expect(page.locator('#view-sent')).toBeVisible();
    await expect(page.locator('#view-form')).toBeHidden();

    const link = await mailLinkFor(email);
    const p2 = await context.newPage();
    await p2.goto(link);
    await expect(p2.locator('#view-ready')).toBeVisible();
    await expect(p2.locator('#pass-name')).toContainText('Anna Muster');
    await expect(p2.locator('#pass-number')).toContainText('PTN-');
    await expect(p2.locator('#pass-valid')).toContainText('31.03.2027');
    // Das Token steht nach dem Laden nicht mehr in der URL
    expect(p2.url()).not.toContain('t=');
    expect(p2.url()).toContain('h=');
    if (info.project.name === 'desktop-1440') {
      await expect(p2.locator('#install-desktop')).toBeVisible();
      await expect(p2.locator('#qr svg')).toBeVisible();
    } else {
      await expect(p2.locator('#install-mobile')).toBeVisible();
    }
    // Seite neu laden funktioniert ohne erneutes Token
    await p2.reload();
    await expect(p2.locator('#view-ready')).toBeVisible();
  });

  test('Link kann nicht zweimal verbraucht werden, Karte bleibt über Handoff erreichbar', async ({ page, context }) => {
    const email = uniqueEmail('zweimal');
    await page.goto('/');
    await fillForm(page, { first: 'Zora', last: 'Zwei', email });
    await page.locator('#submit').click();
    await expect(page.locator('#view-sent')).toBeVisible();
    const link = await mailLinkFor(email);
    const a = await context.newPage();
    await a.goto(link);
    await expect(a.locator('#view-ready')).toBeVisible();
    const b = await context.newPage();
    await b.goto(link);
    await expect(b.locator('#view-error')).toBeVisible();
  });

  test('Validierung: leere Felder, falsche Domain, Chip ergänzt @partner.example', async ({ page }) => {
    await page.goto('/');
    await page.locator('#submit').click();
    await expect(page.locator('#first-err')).not.toBeEmpty();
    await expect(page.locator('#last-err')).not.toBeEmpty();
    await expect(page.locator('#email-err')).not.toBeEmpty();
    await expect(page.locator('#view-sent')).toBeHidden();

    await fillForm(page, { first: 'Anna', last: 'Muster', email: 'anna@gmail.com' });
    await page.locator('#private').focus();
    await expect(page.locator('#email-err')).toContainText('Partner-Adresse');

    await page.locator('#email').fill('anna.muster');
    await page.locator('#private').focus();
    await expect(page.locator('#chip')).toBeVisible();
    await page.locator('#chip').click();
    await expect(page.locator('#email')).toHaveValue('anna.muster@partner.example');
  });

  test('Honeypot ist für Menschen unsichtbar und nicht fokussierbar', async ({ page }) => {
    await page.goto('/');
    const box = await page.locator('#website').boundingBox();
    const hidden = !box || box.width < 2 || box.x < -100;
    expect(hidden).toBe(true);
    await expect(page.locator('#website')).toHaveAttribute('tabindex', '-1');
  });

  test('Sprache umschalten (DE ↔ EN) und merken', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    await page.locator('#lang').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('#submit')).toContainText(/send|get|link/i);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });

  test('Englischer Browser startet trotzdem auf Deutsch', async ({ browser }) => {
    const ctx = await browser.newContext({ locale: 'en-GB' });
    const page = await ctx.newPage();
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    await ctx.close();
  });

  test('Netzwerkfehler und Ratenlimit zeigen verständliche Meldung', async ({ page }) => {
    await page.goto('/');
    await fillForm(page, { first: 'Rita', last: 'Rate', email: 'rate@partner.example' });
    await page.locator('#submit').click();
    await expect(page.locator('#form-error')).toBeVisible();
    await expect(page.locator('#view-sent')).toBeHidden();
  });
});

test.describe('Fehlerzustände der Karten-Seite', () => {
  for (const t of ['expired', 'used', 'invalid', 'netfail']) {
    test(`Token «${t}» zeigt Fehleransicht mit nächstem Schritt`, async ({ page }) => {
      await page.goto(`/karte/?t=${t}`);
      await expect(page.locator('#view-error')).toBeVisible();
      await expect(page.locator('#error-primary')).toBeVisible();
    });
  }

  test('Bereits installierte Karte zeigt Hinweis und «erneut hinzufügen»', async ({ page }) => {
    await page.goto('/karte/?t=installed');
    await expect(page.locator('#view-ready')).toBeVisible();
    await expect(page.locator('#install-mobile')).toBeHidden(); await expect(page.locator('#install-desktop')).toBeHidden();
    await expect(page.locator('#readd')).toBeVisible();
  });

  test('Ohne Token: kein Absturz, Fehleransicht', async ({ page }) => {
    await page.goto('/karte/');
    await expect(page.locator('#view-error')).toBeVisible();
  });

  test('In-App-Browser: Zwischenseite, bevor der Link verbraucht wird', async ({ browser }) => {
    const ctx = await browser.newContext({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 300.0', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    await page.goto('/karte/?t=demo');
    await expect(page.locator('#view-iab')).toBeVisible();
    await expect(page.locator('#view-ready')).toBeHidden();
    await ctx.close();
  });
});

test.describe('Datenschutz und Hygiene', () => {
  test('Keine Anfragen an Fremdserver ausser der API, keine Cookies', async ({ page, context }) => {
    const hosts = new Set<string>();
    page.on('request', (r) => { const u = new URL(r.url()); if (!u.protocol.startsWith('data') && !u.protocol.startsWith('blob')) hosts.add(u.host); });
    await page.goto('/');
    await page.goto('/standorte/');
    await page.goto('/datenschutz/');
    await page.goto('/karte/?t=demo');
    await expect(page.locator('#view-ready')).toBeVisible();
    expect([...hosts].filter((h) => h !== 'localhost:4173' && h !== 'localhost:8787')).toEqual([]);
    expect(await context.cookies()).toEqual([]);
  });

  test('CSP vorhanden und keine Inline-Skripte', async ({ page }) => {
    await page.goto('/');
    const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
    expect(csp).toContain("default-src 'self'");
    expect(csp).not.toContain('unsafe-inline');
    expect(await page.locator('script:not([src])').count()).toBe(0);
  });

  test('Standorte: 19 Espresso Bars', async ({ page }) => {
    await page.goto('/standorte/');
    await expect(page.locator('main li, main article').filter({ hasText: /\d{4}/ })).toHaveCount(19);
  });
});
