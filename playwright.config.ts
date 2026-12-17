import { defineConfig, devices } from '@playwright/test';

// Alle Profile laufen mit Chromium (in der Entwicklungsumgebung ist nur Chromium vorhanden). Für echtes Safari: Real-Device-Liste in docs/.
const exe = process.env.PW_CHROMIUM_PATH || (process.env.CI ? undefined : '/opt/pw-browsers/chromium');
const launchOptions = { executablePath: exe, args: ['--no-sandbox'] };
const mobile = (name: keyof typeof devices) => ({ ...devices[name], defaultBrowserType: 'chromium' as const, launchOptions, locale: 'de-CH' });

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  expect: { timeout: 8_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { baseURL: 'http://localhost:4173', trace: 'off' },
  projects: [
    { name: 'iphone-13', use: mobile('iPhone 13') },
    { name: 'pixel-7', use: mobile('Pixel 7') },
    { name: 'desktop-1440', use: { viewport: { width: 1440, height: 900 }, launchOptions, locale: 'de-CH' } },
  ],
  webServer: [
    { command: 'node dev/mock-api.mjs', url: 'http://localhost:8787/?a=ping', reuseExistingServer: !process.env.CI, timeout: 20_000 },
    { command: 'npx vite build --mode test && npx vite preview --port 4173 --strictPort', url: 'http://localhost:4173/', reuseExistingServer: !process.env.CI, timeout: 90_000 },
  ],
});
