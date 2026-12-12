// Pilot audit (paper, Appendix E): each home page is measured three times with
// Lighthouse (PageSpeed Insights, mobile, cold cache); the run with the median
// transfer is reported. Emissions: CO2.js, SWDM v4, global grid intensity.
//
//   PAGESPEED_API_KEY=... node scripts/pilot-audit.mjs out.json
import { writeFileSync } from 'node:fs';
import { co2 } from '@tgwf/co2';

const SITES = [
  ['King Saud University', 'Saudi Arabia', 'https://ksu.edu.sa'],
  ['Baku State University', 'Azerbaijan', 'http://bsu.edu.az'],
  ['Arizona State University', 'United States', 'https://www.asu.edu'],
  ['Istanbul Technical University', 'Türkiye', 'https://www.itu.edu.tr'],
  ['Stellenbosch University', 'South Africa', 'https://www.su.ac.za'],
  ['American University of Sharjah', 'United Arab Emirates', 'https://www.aus.edu'],
];
const RUNS = 3;
const key = process.env.PAGESPEED_API_KEY;
const model = new co2({ model: 'swd', version: 4 });
const ratings = [['A+', 0.04], ['A', 0.079], ['B', 0.145], ['C', 0.209], ['D', 0.278], ['E', 0.359], ['F', Infinity]];
const rating = (g) => ratings.find(([, m]) => g <= m)[0];
// Lighthouse audits that map to fixes F01, F04, F07, F08 (as in src/data/fixes.json).
const AUDITS = {
  F01: ['image-delivery-insight', 'uses-optimized-images', 'modern-image-formats', 'uses-responsive-images', 'efficient-animated-content'],
  F04: ['unused-javascript', 'legacy-javascript-insight', 'duplicated-javascript-insight', 'third-parties-insight'],
  F07: ['cache-insight', 'uses-long-cache-ttl'],
  F08: ['document-latency-insight', 'uses-text-compression', 'unminified-css', 'unminified-javascript', 'unused-css-rules'],
};
const savingsOf = (a) => {
  const d = a?.details ?? {};
  if (typeof d.overallSavingsBytes === 'number') return d.overallSavingsBytes;
  if (typeof d.debugData?.wastedBytes === 'number') return d.debugData.wastedBytes;
  return (d.items ?? []).reduce((s, i) => s + (Number(i?.wastedBytes) || 0), 0);
};

async function run(url) {
  const q = new URLSearchParams({ url, strategy: 'mobile', category: 'performance', key });
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${q}`);
    const b = await r.json();
    if (!b.error) {
      const a = b.lighthouseResult.audits;
      const items = a['network-requests']?.details?.items ?? [];
      const byType = {};
      for (const it of items) byType[it.resourceType ?? 'Other'] = (byType[it.resourceType ?? 'Other'] ?? 0) + (it.transferSize || 0);
      const savings = Object.fromEntries(
        Object.entries(AUDITS).map(([fix, ids]) => [fix, ids.filter((id) => a[id] && a[id].score !== null && a[id].score < 0.9).reduce((s, id) => s + savingsOf(a[id]), 0)]),
      );
      return {
        finalUrl: b.lighthouseResult.finalDisplayedUrl,
        lighthouse: b.lighthouseResult.lighthouseVersion,
        transfer: a['total-byte-weight'].numericValue,
        requests: items.length,
        byType,
        savings,
        performance: b.lighthouseResult.categories.performance.score,
        lcp: a['largest-contentful-paint']?.numericValue,
      };
    }
    console.error(`  retry ${url}: ${b.error.message.slice(0, 120)}`);
  }
  throw new Error(`failed: ${url}`);
}

async function green(host) {
  const r = await fetch(`https://api.thegreenwebfoundation.org/api/v3/greencheck/${host}`);
  const b = await r.json();
  return { green: Boolean(b.green), hostedBy: b.hosted_by ?? null };
}

const results = await Promise.all(
  SITES.map(async ([name, country, url]) => {
    const runs = [];
    for (let i = 0; i < RUNS; i++) runs.push(await run(url));
    const sorted = [...runs].sort((x, y) => x.transfer - y.transfer);
    const med = sorted[Math.floor(RUNS / 2)];
    const host = new URL(med.finalUrl).hostname;
    const gc = await green(host);
    // No green-hosting adjustment: the Greencheck often sees a CDN, not the origin.
    const gramsGreenAdjusted = model.perByte(med.transfer, gc.green);
    const grams = model.perByte(med.transfer, false);
    const gramsGlobal = grams;
    console.error(`${name}: ${(med.transfer / 1e6).toFixed(2)} MB, ${grams.toFixed(3)} g`);
    return {
      name, country, url, ...med, host, ...gc,
      runsTransfer: runs.map((r) => r.transfer),
      grams, gramsGlobal, ...(gc.green ? { gramsGreenAdjusted } : {}), rating: rating(grams),
      underHomeLimit: grams < 1, underPageLimit: grams < 0.35,
    };
  }),
);
const out = { measuredAt: new Date().toISOString(), method: 'PSI mobile, 3 runs, median transfer; CO2.js SWDM v4 global grid, no green-hosting adjustment (gramsGreenAdjusted: with it)', results };
writeFileSync(process.argv[2] ?? 'pilot.json', JSON.stringify(out, null, 2));
console.error('written');
