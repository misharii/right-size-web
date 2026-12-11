// The PDF report: an HTML document laid out for print. The browser's
// "Save as PDF" turns it into a file, so no PDF library is downloaded and the
// server does no extra work. Every value is escaped.
import { esc, fixTitle, grams, kb, type Facts, type Issue } from './client';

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

const kg = (g: number) => (g >= 1e6 ? `${(g / 1e6).toFixed(2)} t` : `${(g / 1000).toFixed(1)} kg`);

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
  const origin = input.origin ?? location.origin;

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

  <h2>Method and limits</h2>
  <p class="r-small">Bytes are converted to energy with fixed intensities for data centres, networks and devices (0.300 kWh/GB)
  and multiplied by the global average grid intensity (494 g CO<sub>2</sub>e/kWh), about 0.15 g per MB; for verified green hosts
  CO2.js uses a renewable intensity for the data-centre share. Savings are Lighthouse's own estimates. Bytes are a proxy for energy:
  server-side processing and idle servers are not counted, and the same page measured twice can differ. Use these figures to compare
  pages and track progress, not as exact emissions.
  <strong>This is an independent estimate, not an EFWA audit or accreditation.</strong></p>
  <p class="r-small">Sources: ${SOURCES.map(([t, u]) => `${esc(t)} (${esc(u)})`).join('; ')}.</p>

  <footer class="r-foot r-small">
    Measure again: ${esc(origin)}/calculator?url=${encodeURIComponent(f.url)}<br>
    ${input.footerNote ? esc(input.footerNote) : `The visit that produced this report transferred ${esc(kb(m.bytes))} (about ${esc(grams((m.bytes * 0.3 * 494) / 1e9))} g CO<sub>2</sub>e)
    and used ${m.tokens.toLocaleString('en')} decision-model tokens.`} Right-Size: ${esc(origin)}
  </footer>`;
}

/** Fill the print container and open the browser's print dialog ("Save as PDF"). */
export function printReport(input: ReportInput) {
  let root = document.getElementById('report-root');
  if (!root) {
    root = document.createElement('article');
    root.id = 'report-root';
    document.body.append(root);
  }
  root.innerHTML = reportHtml(input);
  const title = document.title;
  const day = new Date(input.facts.measuredAt).toISOString().slice(0, 10);
  // The PDF file name defaults to the document title in most browsers.
  document.title = `Right-Size report - ${input.facts.host} - ${day}`;
  const restore = () => {
    document.title = title;
    window.removeEventListener('afterprint', restore);
  };
  window.addEventListener('afterprint', restore);
  window.print();
}
