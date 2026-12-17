import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { fillForm, mailLinkFor, uniqueEmail } from './helpers';

const scan = async (page: import('@playwright/test').Page) =>
  (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze()).violations;
const fmt = (v: Awaited<ReturnType<typeof scan>>) => v.map((x) => `${x.id}: ${x.nodes.map((n) => n.target.join(' ')).join(' | ')}`).join('\n');

test.describe('Barrierefreiheit (axe, WCAG 2.2 AA)', () => {
  test('Formular leer, mit Fehlern und gefüllt', async ({ page }) => {
    await page.goto('/');
    expect(fmt(await scan(page))).toBe('');
    await page.locator('#submit').click();
    await expect(page.locator('#first-err')).not.toBeEmpty();
    expect(fmt(await scan(page))).toBe('');
  });

  test('Postfach-Ansicht und Kartenansicht', async ({ page, context }) => {
    const email = uniqueEmail('axe');
    await page.goto('/');
    await fillForm(page, { first: 'Axel', last: 'Test', email });
    await page.locator('#submit').click();
    await expect(page.locator('#view-sent')).toBeVisible();
    expect(fmt(await scan(page))).toBe('');
    const p2 = await context.newPage();
    await p2.goto(await mailLinkFor(email));
    await expect(p2.locator('#view-ready')).toBeVisible();
    expect(fmt(await scan(p2))).toBe('');
  });

  test('Fehleransicht, Standorte, Datenschutz', async ({ page }) => {
    for (const url of ['/karte/?t=expired', '/standorte/', '/datenschutz/']) {
      await page.goto(url);
      await page.waitForTimeout(400);
      expect(fmt(await scan(page)), url).toBe('');
    }
  });

  test('Englische Fassung', async ({ page }) => {
    await page.goto('/');
    await page.locator('#lang').click();
    expect(fmt(await scan(page))).toBe('');
  });
});

test.describe('Mobile Layout', () => {
  test('Kein horizontales Scrollen, Tap-Ziele mindestens 48 px', async ({ page }, info) => {
    test.skip(info.project.name === 'desktop-1440', 'nur mobil');
    for (const url of ['/', '/karte/?t=demo', '/karte/?t=expired']) {
      await page.goto(url);
      await page.waitForTimeout(500);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(overflow, `Überlauf ${url}`).toBeLessThanOrEqual(0);
      const small = await page.evaluate(() => {
        const out: string[] = [];
        document.querySelectorAll<HTMLElement>('button, a[href], input:not([type=hidden]):not(#website), summary, select').forEach((el) => {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden') return;
          if (el.id === 'website') return;
          if (el instanceof HTMLInputElement && el.closest('label.check')) return; // die ganze Zeile ist das Tap-Ziel
          // Fliesstext-Links (innerhalb von Absätzen) sind von der Mindestgrösse ausgenommen (WCAG 2.5.8 «inline»)
          if (el.tagName === 'A' && el.closest('p, li') && cs.display === 'inline') return;
          if (r.height < 47.5 || r.width < 47.5) out.push(`${el.tagName}#${el.id || el.textContent?.trim().slice(0, 20)} ${Math.round(r.width)}x${Math.round(r.height)}`);
        });
        return out;
      });
      expect(small, `Tap-Ziele ${url}`).toEqual([]);
    }
  });
});
