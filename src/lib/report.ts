// The PDF report: an HTML document laid out for print. The browser's
// "Save as PDF" turns it into a file, so no PDF library is downloaded and the
// server does no extra work. Every value is escaped.
import { esc, fileName, fixTitle, grams, kb, pathOf, safeShot, summarise, type Facts, type Issue, type PageResult } from './client';

export interface ReportPlanItem {
  id: string;
  title: string;
  why: string;
  how: string;
  who: string;
  effort: string;
  impact: string;
  scope: string;
  savingsBytes: number;
  savingsGrams: number;
}

export interface ReportInput {
  facts: Facts;
  issues: Issue[];
  plan?: { items: ReportPlanItem[]; model: string | null; usage: { input_tokens: number } | null; note: string | null };
  monthlyViews?: number;
  /** Site address for links; defaults to the current page's origin. */
  origin?: string;
  /** Replaces the visit-footprint line, e.g. for reports produced in batch. */
  footerNote?: string;
}

const RATINGS: Array<[string, number]> = [['A+', 0.04], ['A', 0.079], ['B', 0.145], ['C', 0.209], ['D', 0.278], ['E', 0.359], ['F', Infinity]];
const ratingFor = (g: number) => RATINGS.find(([, max]) => g <= max)![0];

const SOURCES: Array<[string, string]> = [
  ['Sustainable Web Design Model v4', 'https://sustainablewebdesign.org/estimating-digital-emissions/'],
  ['CO2.js, Green Web Foundation', 'https://developers.thegreenwebfoundation.org/co2js/overview/'],
  ['Digital carbon ratings', 'https://sustainablewebdesign.org/digital-carbon-ratings/'],
  ['EFWA Carbon-Conscious Website Accreditation', 'https://ecofriendlyweb.org/carbon-conscious-website-accreditation/'],
  ['PageSpeed Insights API (Lighthouse)', 'https://developers.google.com/speed/docs/insights/v5/get-started'],
  ['Green Web Foundation Greencheck', 'https://www.thegreenwebfoundation.org/green-web-check/'],
];

/** Projection after the two content quick wins: F01 (images) and F02 (video). */
export function quickWins(facts: Facts, issues: Issue[]) {
  const saved = issues.filter((i) => i.fixId === 'F01' || i.fixId === 'F02').reduce((s, i) => s + i.savingsBytes, 0);
  const after = Math.max(0, facts.transferBytes - Math.min(saved, facts.transferBytes));
  // SWDM emissions are linear in bytes for a given hosting type.
  const g = facts.transferBytes > 0 ? (facts.grams * after) / facts.transferBytes : 0;
  return { saved, after, grams: g, rating: ratingFor(g), underLimit: g < facts.efwaLimit };
}

function meter() {
  try {
    const m = JSON.parse(sessionStorage.getItem('rs-meter') || '{}');
    return { bytes: (m.prev || 0) + (m.page || 0), tokens: m.tok || 0 };
  } catch {
    return { bytes: 0, tokens: 0 };
  }
}

/** Links in a report point to the public site, even when it was made on a local copy. */
const PUBLIC_ORIGIN = 'https://right-size.cloud.run';
const siteOrigin = () => (/^(localhost|127\.|\[::1\])/.test(location.hostname) ? PUBLIC_ORIGIN : location.origin);

const kg = (g: number) => (g >= 1e6 ? `${(g / 1e6).toFixed(2)} t` : `${(g / 1000).toFixed(1)} kg`);

/** Screenshot beside the list of the largest images and videos, with links. */
function shotAndMedia(f: Facts): string {
  const shot = safeShot(f.screenshot);
  const media = f.largestMedia ?? [];
  if (!shot && !media.length) return '';
  return `<div class="r-page">
    ${shot ? `<img class="r-shot" src="${shot}" alt="Screenshot of ${esc(f.finalUrl)}">` : ''}
    <div>${media.length
      ? `<h3>Largest images and videos</h3><ol class="r-media">${media
          .map((m) => `<li><a href="${esc(m.url)}">${esc(fileName(m.url))}</a><br><span class="r-muted">${esc(m.type.toLowerCase())}, ${esc(kb(m.bytes))} · ${esc(m.url.length > 90 ? m.url.slice(0, 87) + '…' : m.url)}</span></li>`)
          .join('')}</ol>`
      : '<p class="r-muted">No large images or videos.</p>'}</div>
  </div>`;
}

const METHOD = `<h2>Method and limits</h2>
  <p class="r-small">Bytes are converted to energy with fixed intensities for data centres, networks and devices (0.300 kWh/GB)
  and multiplied by the global average grid intensity (494 g CO<sub>2</sub>e/kWh), about 0.15 g per MB; for verified green hosts
  CO2.js uses a renewable intensity for the data-centre share. Savings are Lighthouse's own estimates. Bytes are a proxy for energy:
  server-side processing and idle servers are not counted, and the same page measured twice can differ. Use these figures to compare
  pages and track progress, not as exact emissions.
  <strong>This is an independent estimate, not an EFWA audit or accreditation.</strong></p>
  <p class="r-small">Sources: ${SOURCES.map(([t, u]) => `${esc(t)} (${esc(u)})`).join('; ')}.</p>`;

export function reportHtml(input: ReportInput): string {
  const { facts: f, issues, plan, monthlyViews } = input;
  const qw = quickWins(f, issues);
  const date = new Date(f.measuredAt);
  const types = Object.entries(f.bytesByType).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const max = types[0]?.[1] || 1;
  const limit = f.isHome ? "EFWA's home-page limit (1 g)" : "EFWA's page limit (0.35 g)";
  const green =
    f.green === true
      ? `Reported as green${f.greenHostedBy ? ` (${esc(f.greenHostedBy)})` : ''}. If this is a content-delivery network, the origin servers may not be green.`
      : f.green === false ? 'Not verified as green.' : 'Could not be checked.';
  const views = monthlyViews && monthlyViews > 0 ? Math.round(monthlyViews) : 0;
  const m = meter();
  const origin = input.origin ?? siteOrigin();

  const yearly = views
    ? `<h2>Yearly estimate</h2>
      <p>At ${views.toLocaleString('en')} views a month (${(views * 12).toLocaleString('en')} a year), this page emits about
      <strong>${kg(f.grams * views * 12)} CO<sub>2</sub>e a year</strong>${qw.saved > 0 ? `, or about <strong>${kg(qw.grams * views * 12)}</strong> after the quick wins` : ''}.
      Every view also transfers ${esc(kb(f.transferBytes))} to the visitor's device.</p>`
    : '';

  const planHtml = plan
    ? `<h2>Fix plan</h2>
      ${plan.note ? `<p class="r-note">${esc(plan.note)}</p>` : ''}
      <ol class="r-plan">${plan.items
        .map(
          (i) => `<li><strong>${esc(i.title)}</strong> <span class="r-muted">(${esc(i.id)} · effort ${esc(i.effort)} · impact ${esc(i.impact)}${
            i.savingsBytes > 10_240 ? ` · saves about ${esc(kb(i.savingsBytes))}, ${esc(grams(i.savingsGrams))} g per view` : ''
          })</span>
          <br>${esc(i.why)}<br><em>How:</em> ${esc(i.how)}<br><em>Who:</em> ${esc(i.who)}</li>`,
        )
        .join('')}</ol>
      <p class="r-muted">Savings of different fixes overlap and cannot be added together.</p>
      ${plan.model && plan.usage ? `<p class="r-muted">Fixes chosen by the decision model ${esc(plan.model)} from a reviewed library (${plan.usage.input_tokens.toLocaleString('en')} input tokens; no text generated).</p>` : ''}`
    : `<h2>Fix plan</h2><p>For a ranked plan that also covers hosting and idle servers, use the adviser: <a href="${esc(origin)}/adviser?url=${encodeURIComponent(f.url)}">${esc(origin)}/adviser</a>.</p>`;

  return `
  <header class="r-head">
    <div><strong>Right-Size</strong> · website carbon report</div>
    <div class="r-muted">A Future 17 × EFWA project</div>
  </header>
  <h1>${esc(f.host)}</h1>
  <p class="r-muted">${esc(f.finalUrl)}<br>Measured ${esc(date.toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' }))} ·
  Lighthouse ${esc(f.lighthouseVersion ?? '')}, mobile, first visit · Sustainable Web Design Model v4 (CO2.js), global grid average</p>

  <table class="r-summary">
    <tr><th>Emissions per page view</th><td><strong>${esc(grams(f.grams))} g CO<sub>2</sub>e</strong></td></tr>
    <tr><th>Digital carbon rating</th><td><strong>${esc(f.rating)}</strong> (A+ best, F worst)</td></tr>
    <tr><th>${limit}</th><td>${f.underLimit ? 'Under the limit' : '<strong>Over the limit</strong>'}</td></tr>
    <tr><th>Data transferred</th><td>${esc(kb(f.transferBytes))} in ${f.requests} requests (median web page: about 2.4 MB)</td></tr>
    <tr><th>Hosting</th><td>${green}</td></tr>
  </table>

  ${shotAndMedia(f)}

  <h2>Where the bytes go</h2>
  <div class="r-bars">${types
    .map(([t, v]) => `<div><span>${esc(t)}</span><i style="width:${Math.max(1, (v / max) * 100).toFixed(1)}%"></i><span>${esc(kb(v))} · ${((100 * v) / (f.transferBytes || 1)).toFixed(0)}%</span></div>`)
    .join('')}</div>

  <h2>Issues found</h2>
  ${issues.length ? `<ul>${issues.map((i) => `<li>${esc(fixTitle(i.fixId))} (${esc(i.fixId)})${i.savingsBytes > 10_240 ? `: about ${esc(kb(i.savingsBytes))} could be saved${i.fixId === 'F07' ? ' for returning visitors' : ''}` : ''}</li>`).join('')}</ul>` : '<p>No major issues were found by the measurement.</p>'}

  <h2>If you fix the quick wins</h2>
  ${qw.saved > 0
    ? `<p>Compressing and resizing images (F01) and making video click-to-play (F02) are tasks for content editors and need no developer.
       They would reduce this page from ${esc(kb(f.transferBytes))} to about <strong>${esc(kb(qw.after))}</strong>
       (${((100 * qw.saved) / (f.transferBytes || 1)).toFixed(0)}% less) and from ${esc(grams(f.grams))} g to about
       <strong>${esc(grams(qw.grams))} g</strong> per view, rating <strong>${esc(qw.rating)}</strong>,
       ${qw.underLimit ? 'under' : 'still over'} ${limit}.</p>`
    : '<p>No image or video savings were found; see the issues above and the fix plan.</p>'}
  ${yearly}
  ${planHtml}

  <h2>Next steps</h2>
  <ol>
    <li>Apply the fixes above, starting with the ones that need no developer.</li>
    <li>Measure again with the same settings and keep this report as your baseline.</li>
    <li>Re-measure every quarter: pages grow heavier as content is added.</li>
    <li>When pages stay under the limits on green hosting, consider EFWA's Carbon-Conscious Website Accreditation.</li>
  </ol>

  ${METHOD}

  <footer class="r-foot r-small">
    Measure again: ${esc(origin)}/calculator?url=${encodeURIComponent(f.url)}<br>
    ${input.footerNote ? esc(input.footerNote) : `The visit that produced this report transferred ${esc(kb(m.bytes))} (about ${esc(grams((m.bytes * 0.3 * 494) / 1e9))} g CO<sub>2</sub>e)
    and used ${m.tokens.toLocaleString('en')} decision-model tokens.`} Right-Size: ${esc(origin)}
  </footer>`;
}

export interface SiteReportInput {
  pages: PageResult[];
  monthlyViews?: number;
  origin?: string;
}

/** Report for a whole site: ranked summary, common issues, then one section per page. */
export function siteReportHtml(input: SiteReportInput): string {
  const sum = summarise(input.pages);
  const first = sum.pages[0].facts;
  const host = new URL(first.finalUrl).hostname;
  const origin = input.origin ?? siteOrigin();
  const date = new Date(Math.max(...sum.pages.map((p) => Date.parse(p.facts.measuredAt))));
  const views = input.monthlyViews && input.monthlyViews > 0 ? Math.round(input.monthlyViews) : 0;
  const green = first.green === true ? `Reported as green${first.greenHostedBy ? ` (${esc(first.greenHostedBy)})` : ''}.` : first.green === false ? 'Not verified as green.' : 'Could not be checked.';
  const qwAll = sum.pages.map((p) => quickWins(p.facts, p.issues));
  const meanAfter = qwAll.reduce((s, q) => s + q.grams, 0) / (qwAll.length || 1);

  const pageSections = sum.pages
    .map((p, i) => {
      const f = p.facts;
      const qw = qwAll[i];
      const limit = f.isHome ? 'home-page limit (1 g)' : 'page limit (0.35 g)';
      return `<section class="r-pagesec">
        <h2>${i + 1}. ${esc(pathOf(f.finalUrl))} <span class="r-muted">· ${esc(f.rating)} · ${esc(grams(f.grams))} g</span></h2>
        <p class="r-muted"><a href="${esc(f.finalUrl)}">${esc(f.finalUrl)}</a></p>
        <table class="r-summary">
          <tr><th>Emissions per view</th><td><strong>${esc(grams(f.grams))} g CO<sub>2</sub>e</strong>, rating <strong>${esc(f.rating)}</strong>, rank ${i + 1} of ${sum.pages.length} (1 = heaviest)</td></tr>
          <tr><th>EFWA ${limit}</th><td>${f.underLimit ? 'Under' : '<strong>Over</strong>'}</td></tr>
          <tr><th>Data transferred</th><td>${esc(kb(f.transferBytes))} in ${f.requests} requests</td></tr>
          <tr><th>After the quick wins</th><td>${qw.saved > 0 ? `about ${esc(kb(qw.after))}, ${esc(grams(qw.grams))} g, rating ${esc(qw.rating)}` : 'no image or video savings found'}</td></tr>
        </table>
        ${shotAndMedia(f)}
        <h3>Issues found</h3>
        ${p.issues.length ? `<ul>${p.issues.map((x) => `<li>${esc(fixTitle(x.fixId))} (${esc(x.fixId)})${x.savingsBytes > 10_240 ? `: about ${esc(kb(x.savingsBytes))}${x.fixId === 'F07' ? ' for returning visitors' : ''}` : ''}</li>`).join('')}</ul>` : '<p>No major issues found.</p>'}
      </section>`;
    })
    .join('');

  return `
  <header class="r-head">
    <div><strong>Right-Size</strong> · website carbon report, ${sum.pages.length} pages</div>
    <div class="r-muted">A Future 17 × EFWA project</div>
  </header>
  <h1>${esc(host)}</h1>
  <p class="r-muted">Measured ${esc(date.toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' }))} ·
  Lighthouse ${esc(first.lighthouseVersion ?? '')}, mobile, first visit · Sustainable Web Design Model v4 (CO2.js), global grid average</p>

  <table class="r-summary">
    <tr><th>Site rating (mean of ${sum.pages.length} pages)</th><td><strong>${esc(sum.rating)}</strong>, ${esc(grams(sum.meanGrams))} g CO<sub>2</sub>e per page view</td></tr>
    <tr><th>Pages over EFWA's limits</th><td>${sum.overLimit ? `<strong>${sum.overLimit} of ${sum.pages.length}</strong>` : `None of ${sum.pages.length}`} (home page 1 g, other pages 0.35 g)</td></tr>
    <tr><th>Data transferred</th><td>${esc(kb(sum.totalBytes))} for all ${sum.pages.length} pages</td></tr>
    <tr><th>After the quick wins</th><td>about ${esc(grams(meanAfter))} g per page view on average, rating ${esc(ratingFor(meanAfter))}</td></tr>
    <tr><th>Hosting</th><td>${green}</td></tr>
    ${views ? `<tr><th>Yearly estimate</th><td>at ${views.toLocaleString('en')} views a month, about <strong>${kg(sum.meanGrams * views * 12)} CO<sub>2</sub>e a year</strong> (mean page)</td></tr>` : ''}
  </table>

  <h2>Pages ranked, heaviest first</h2>
  <table class="r-rank">
    <thead><tr><th>#</th><th>Page</th><th>Size</th><th>g / view</th><th>Rating</th><th>Limit</th></tr></thead>
    <tbody>${sum.pages
      .map((p, i) => `<tr><td>${i + 1}</td><td><a href="${esc(p.facts.finalUrl)}">${esc(pathOf(p.facts.finalUrl))}</a></td><td>${esc(kb(p.facts.transferBytes))}</td>
        <td>${esc(grams(p.facts.grams))}</td><td>${esc(p.facts.rating)}</td><td>${p.facts.underLimit ? 'Under' : '<strong>Over</strong>'}</td></tr>`)
      .join('')}</tbody>
  </table>

  <h2>Most common issues</h2>
  ${sum.fixes.length
    ? `<ul>${sum.fixes.map((x) => `<li>${esc(fixTitle(x.fixId))} (${esc(x.fixId)}): ${x.pages} of ${sum.pages.length} pages</li>`).join('')}</ul>
       <p class="r-muted">Fix the shared templates and media library first: one change then helps every page.</p>`
    : '<p>No major issues were found.</p>'}
  <p>For a ranked fix plan that also covers hosting and idle servers: ${esc(origin)}/adviser</p>

  ${pageSections}

  ${METHOD}
  <footer class="r-foot r-small">Measure again: ${esc(origin)}/calculator?url=${encodeURIComponent(first.url)}&amp;mode=site · Right-Size: ${esc(origin)}</footer>`;
}

export function printSiteReport(input: SiteReportInput) {
  const host = new URL(input.pages[0].facts.finalUrl).hostname;
  openPrint(siteReportHtml(input), `Right-Size site report - ${host} - ${input.pages[0].facts.measuredAt.slice(0, 10)}`);
}

/** Fill the print container and open the browser's print dialog ("Save as PDF"). */
export function printReport(input: ReportInput) {
  const day = new Date(input.facts.measuredAt).toISOString().slice(0, 10);
  openPrint(reportHtml(input), `Right-Size report - ${input.facts.host} - ${day}`);
}

function openPrint(html: string, pdfTitle: string) {
  let root = document.getElementById('report-root');
  if (!root) {
    root = document.createElement('article');
    root.id = 'report-root';
    document.body.append(root);
  }
  root.innerHTML = html;
  const title = document.title;
  // The PDF file name defaults to the document title in most browsers.
  document.title = pdfTitle;
  const restore = () => {
    document.title = title;
    window.removeEventListener('afterprint', restore);
  };
  window.addEventListener('afterprint', restore);
  window.print();
}
