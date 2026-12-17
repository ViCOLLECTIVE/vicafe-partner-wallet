import { defineConfig, loadEnv, type Plugin } from 'vite';
import { resolve } from 'node:path';

/** Content-Security-Policy nur im Build einsetzen (der Dev-Server braucht Inline-HMR). */
function csp(apiOrigin: string): Plugin {
  const connect = ["'self'", 'https://script.google.com', 'https://script.googleusercontent.com'];
  if (apiOrigin && !connect.includes(apiOrigin)) connect.push(apiOrigin);
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src ${connect.join(' ')}`,
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ');
  return {
    name: 'vv-csp',
    apply: 'build',
    transformIndexHtml: (html) =>
      html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${policy}">`),
  };
}

/** Schreibt dist/CNAME aus VITE_CUSTOM_DOMAIN (eigene Domain für GitHub Pages). Ohne Wert keine Datei. */
function cname(domain: string): Plugin {
  return {
    name: 'vv-cname',
    apply: 'build',
    generateBundle() { if (domain) this.emitFile({ type: 'asset', fileName: 'CNAME', source: domain + '\n' }); },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  let apiOrigin = '';
  try { apiOrigin = env.VITE_API_URL ? new URL(env.VITE_API_URL).origin : ''; } catch { /* leer */ }
  return {
    base: process.env.VITE_BASE ?? '/',
    plugins: [csp(apiOrigin), cname(env.VITE_CUSTOM_DOMAIN ?? '')],
    build: {
      target: 'es2022',
      modulePreload: { polyfill: false },
      cssCodeSplit: false,
      rollupOptions: {
        input: {
          home: resolve(import.meta.dirname, 'index.html'),
          karte: resolve(import.meta.dirname, 'karte/index.html'),
          standorte: resolve(import.meta.dirname, 'standorte/index.html'),
          datenschutz: resolve(import.meta.dirname, 'datenschutz/index.html'),
        },
      },
    },
    server: { port: 5173 },
  };
});
