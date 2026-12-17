import { readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
const dir = 'dist/assets';
let total = 0;
for (const f of readdirSync(dir).filter((x) => x.endsWith('.js'))) {
  const gz = gzipSync(readFileSync(join(dir, f))).length; total += gz;
  console.log(`${f}: ${(gz / 1024).toFixed(2)} kB gzip`);
}
console.log(`JS gesamt: ${(total / 1024).toFixed(2)} kB gzip (Grenze 30 kB)`);
if (total > 30 * 1024) process.exit(1);
