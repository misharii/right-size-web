// Page-weight budget: every built page, with the CSS and JS it references,
// must stay under the A+ rating (272 KB). Run after `astro build`.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

const ROOT = 'dist/client';
const BUDGET = 272 * 1024;
const files = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? files(join(d, f)) : [join(d, f)]));
const size = (p) => gzipSync(readFileSync(p)).length;

let failed = false;
for (const page of files(ROOT).filter((f) => f.endsWith('.html'))) {
  const html = readFileSync(page, 'utf8');
  // Referenced assets, plus the JS chunks they import (one level is enough for Astro).
  const direct = [...html.matchAll(/(?:src|href)="(\/[^"]+\.(?:js|css|svg))"/g)].map((m) => join(ROOT, m[1]));
  const chunks = direct.filter((a) => a.endsWith('.js')).flatMap((a) => {
    try { return [...readFileSync(a, 'utf8').matchAll(/["'](\.\/[^"']+\.js)["']/g)].map((m) => join(a, '..', m[1])); } catch { return []; }
  });
  const assets = [...new Set([...direct, ...chunks])];
  const total = size(page) + assets.reduce((s, a) => { try { return s + size(a); } catch { return s; } }, 0);
  const ok = total <= BUDGET;
  failed ||= !ok;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${(total / 1024).toFixed(1).padStart(6)} KB  /${relative(ROOT, page).replace(/\\/g, '/')}`);
}
if (failed) {
  console.error(`Budget exceeded: pages must stay under ${BUDGET / 1024} KB (rating A+).`);
  process.exit(1);
}
