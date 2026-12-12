// Whole-site audit of the team's universities: turn the calculator's saved
// site-mode results (one JSON per university, from window.rsSite) into
// src/data/universities-site.json for the website and a copy for the paper.
//
//   node scripts/site-results.mjs <dir-with-slug.json-files> [paper-data-out.json]
//
// Screenshots are dropped: they are in the PDF reports.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [, , dir, paperOut] = process.argv;
const pilot = JSON.parse(readFileSync('src/data/universities.json', 'utf8'));
const RATINGS = [['A+', 0.04], ['A', 0.079], ['B', 0.145], ['C', 0.209], ['D', 0.278], ['E', 0.359], ['F', Infinity]];
const rating = (g) => RATINGS.find(([, m]) => g <= m)[0];
const path = (u) => { const x = new URL(u); return decodeURIComponent(x.pathname + x.search) || '/'; };
const r3 = (x) => Number(x.toFixed(3));

const universities = pilot.universities.map((u) => {
  const results = JSON.parse(readFileSync(join(dir, `${u.slug}.json`), 'utf8'));
  const pages = results
    .map(({ facts: f, issues }) => {
      const quick = issues.filter((i) => i.fixId === 'F01' || i.fixId === 'F02').reduce((s, i) => s + i.savingsBytes, 0);
      const after = Math.max(0, f.transferBytes - Math.min(quick, f.transferBytes));
      const media = (f.bytesByType.Image ?? 0) + (f.bytesByType.Media ?? 0);
      return {
        path: path(f.finalUrl),
        url: f.finalUrl,
        isHome: f.isHome,
        transferBytes: f.transferBytes,
        requests: f.requests,
        mediaShare: Number((media / (f.transferBytes || 1)).toFixed(3)),
        grams: r3(f.grams),
        rating: f.rating,
        limit: f.efwaLimit,
        underLimit: f.underLimit,
        afterGrams: r3(f.transferBytes ? (f.grams * after) / f.transferBytes : 0),
        largest: f.largestMedia?.[0] ?? null,
        fixes: issues.map((i) => i.fixId),
        measuredAt: f.measuredAt,
      };
    })
    .sort((a, b) => b.grams - a.grams);
  const n = pages.length;
  const mean = pages.reduce((s, p) => s + p.grams, 0) / n;
  const meanAfter = pages.reduce((s, p) => s + p.afterGrams, 0) / n;
  const total = pages.reduce((s, p) => s + p.transferBytes, 0);
  const media = pages.reduce((s, p) => s + p.mediaShare * p.transferBytes, 0);
  const fixCount = {};
  for (const p of pages) for (const f of p.fixes) fixCount[f] = (fixCount[f] ?? 0) + 1;
  return {
    name: u.name,
    country: u.country,
    slug: u.slug,
    site: u.site,
    pagesMeasured: n,
    meanGrams: r3(mean),
    siteRating: rating(mean),
    overLimit: pages.filter((p) => !p.underLimit).length,
    totalBytes: total,
    mediaShare: Number((media / total).toFixed(3)),
    meanAfterGrams: r3(meanAfter),
    afterRating: rating(meanAfter),
    fixCount,
    heaviest: { path: pages[0].path, url: pages[0].url, grams: pages[0].grams, transferBytes: pages[0].transferBytes },
    lightest: { path: pages[n - 1].path, url: pages[n - 1].url, grams: pages[n - 1].grams },
    pages,
  };
});

const all = universities.flatMap((u) => u.pages);
const out = {
  measuredAt: all.map((p) => p.measuredAt).sort().at(-1),
  method: 'Right-Size calculator, site mode: up to 10 pages per site (home-page links and sitemap, at most two per section; duplicates replaced); one PageSpeed Insights run per page, mobile, first visit; CO2.js SWDM v4, global grid, no green-hosting adjustment',
  totals: {
    pages: all.length,
    overLimit: all.filter((p) => !p.underLimit).length,
    meanGrams: r3(all.reduce((s, p) => s + p.grams, 0) / all.length),
    mediaShare: Number((all.reduce((s, p) => s + p.mediaShare * p.transferBytes, 0) / all.reduce((s, p) => s + p.transferBytes, 0)).toFixed(3)),
    ratingCounts: Object.fromEntries(RATINGS.map(([r]) => [r, all.filter((p) => p.rating === r).length])),
  },
  universities,
};
writeFileSync('src/data/universities-site.json', JSON.stringify(out, null, 2) + '\n');
if (paperOut) writeFileSync(paperOut, JSON.stringify(out, null, 2) + '\n');
for (const u of universities) {
  console.log(`${u.name.padEnd(32)} ${u.pagesMeasured} pages  mean ${u.meanGrams.toFixed(3)} g ${u.siteRating}  over ${u.overLimit}  media ${(u.mediaShare * 100).toFixed(0)}%  heaviest ${u.heaviest.path} ${u.heaviest.grams}  after ${u.meanAfterGrams} ${u.afterRating}`);
}
console.log(JSON.stringify(out.totals));
