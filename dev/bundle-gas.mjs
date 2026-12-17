// Fasst die Apps-Script-Dateien in EINE Datei zusammen, damit man sie in einem Schritt in den Editor kopieren kann.
// Aufruf: node dev/bundle-gas.mjs  → apps-script/bundle/Code.gs  (nicht von Hand ändern, immer neu erzeugen)
import fs from 'node:fs';
const order = ['Config', 'Lib', 'Mail', 'Providers', 'Retention', 'Service', 'SheetStore', 'Export', 'Setup', 'Code'];
const parts = order.map((f) => `// ===== ${f}.js =====\n` + fs.readFileSync(`apps-script/${f}.js`, 'utf8').trimEnd() + '\n');
fs.mkdirSync('apps-script/bundle', { recursive: true });
fs.writeFileSync('apps-script/bundle/Code.gs', '// ERZEUGT mit node dev/bundle-gas.mjs. Nicht von Hand ändern.\n\n' + parts.join('\n'));
fs.copyFileSync('apps-script/appsscript.json', 'apps-script/bundle/appsscript.json');
// Textkopien, die sich überall öffnen lassen (.gs kennt nicht jeder Computer)
fs.copyFileSync('apps-script/bundle/Code.gs', 'apps-script/bundle/Code_gs.txt');
fs.copyFileSync('apps-script/bundle/appsscript.json', 'apps-script/bundle/appsscript_json.txt');
