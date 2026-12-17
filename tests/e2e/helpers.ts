import type { Page } from '@playwright/test';

export const API = 'http://localhost:8787';
let n = 0;
export const uniqueEmail = (tag: string) => `${tag}.${Date.now().toString(36)}${n++}@partner.example`;

export async function fillForm(page: Page, v: { first?: string; last?: string; email?: string; priv?: string; newsletter?: boolean }) {
  if (v.first !== undefined) await page.locator('#first').fill(v.first);
  if (v.last !== undefined) await page.locator('#last').fill(v.last);
  if (v.email !== undefined) await page.locator('#email').fill(v.email);
  if (v.priv !== undefined) await page.locator('#private').fill(v.priv);
  if (v.newsletter) await page.locator('#newsletter').check();
}

export async function mailLinkFor(email: string): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const box = (await (await fetch(`${API}/__dev/outbox`)).json()) as Array<{ to: string; url: string }>;
    const hit = box.filter((m) => m.to === email.toLowerCase()).at(-1);
    if (hit) return hit.url;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Kein Mail für ' + email);
}
