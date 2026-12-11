// Measure this site with the same method it offers to others, and record the
// Lighthouse scores, for the "How this site is built" section of /about.
//
//   PAGESPEED_API_KEY=... node scripts/self-audit.mjs [https://right-size.cloud.run]
//
// Writes src/data/self-audit.json. Re-run after a deploy that changes pages.
import { writeFileSync } from 'node:fs';
import { co2 } from '@tgwf/co2';

const ORIGIN = (process.argv[2] ?? 'https://right-size.cloud.run').replace(/\/$/, '');
const PAGES = ['/', '/calculator', '/adviser', '/universities', '/methodology', '/about'];
const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo'];
const key = process.env.PAGESPEED_API_KEY;
const model = new co2({ model: 'swd', version: 4 });
const ratings = [['A+', 0.04], ['A', 0.079], ['B', 0.145], ['C', 0.209], ['D', 0.278], ['E', 0.359], ['F', Infinity]];
const rating = (g) => ratings.find(([, m]) => g <= m)[0];

async function psi(url) {
  const q = new URLSearchParams({ url, strategy: 'mobile' });
  for (const c of CATEGORIES) q.append('category', c);
  if (key) q.set('key', key);
  for (let attempt = 0; attempt < 5; attempt++) {
    const r = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${q}`);
    const b = await r.json().catch(() => ({}));
    if (r.ok && b.lighthouseResult) return b.lighthouseResult;
    console.error(`  ${url}: ${r.status}, retrying`);
    await new Promise((res) => setTimeout(res, 20_000 * (attempt + 1)));
  }
  throw new Error(`PageSpeed failed for ${url}`);
}

const green = await fetch(`https://api.thegreenwebfoundation.org/api/v3/greencheck/${new URL(ORIGIN).hostname}`)
  .then((r) => r.json())
  .catch(() => ({}));

const pages = [];
let lighthouseVersion = null;
for (const path of PAGES) {
  const lh = await psi(ORIGIN + path);
  const a = lh.audits;
  lighthouseVersion = lh.lighthouseVersion;
  const bytes = Number(a['total-byte-weight']?.numericValue) || 0;
  const g = Number(model.perByte(bytes, green.green === true));
  const scores = Object.fromEntries(Object.entries(lh.categories).map(([id, c]) => [id, Math.round((c.score ?? 0) * 100)]));
  pages.push({
    path,
    transferBytes: bytes,
    requests: a['network-requests']?.details?.items?.length ?? 0,
    grams: Number(g.toFixed(4)),
    rating: rating(g),
    scores,
    lcpMs: Math.round(a['largest-contentful-paint']?.numericValue ?? 0),
  });
  console.log(path, bytes, g.toFixed(4), rating(g), JSON.stringify(scores));
}

writeFileSync(
  'src/data/self-audit.json',
  JSON.stringify(
    {
      origin: ORIGIN,
      measuredAt: new Date().toISOString(),
      method: 'PageSpeed Insights, mobile, first visit; CO2.js SWDM v4',
      lighthouseVersion,
      green: { verified: green.green === true, hostedBy: green.hosted_by ?? null },
      pages,
    },
    null,
    2,
  ) + '\n',
);
