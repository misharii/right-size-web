// Browser helpers shared by the calculator and the adviser.
import library from '../data/fixes.json';

export const fixTitle = (id: string) => library.fixes.find((f) => f.id === id)?.title ?? id;

export function kb(bytes: number): string {
  return bytes >= 1e6 ? `${(bytes / 1e6).toFixed(2)} MB` : `${Math.round(bytes / 1024)} KB`;
}

export function grams(g: number): string {
  return g < 0.01 ? g.toFixed(4) : g.toFixed(3);
}

export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as any;
  if (!res.ok || data.error) throw new Error(data.error || `Request failed (${res.status})`);
  if (data.usage) window.dispatchEvent(new CustomEvent('rs:usage', { detail: data.usage }));
  if (data.plan?.usage) window.dispatchEvent(new CustomEvent('rs:usage', { detail: data.plan.usage }));
  return data as T;
}

export interface Facts {
  url: string; finalUrl: string; host: string; isHome: boolean;
  transferBytes: number; requests: number; bytesByType: Record<string, number>;
  grams: number; rating: string; efwaLimit: number; underLimit: boolean;
  green: boolean | null; greenHostedBy: string | null; measuredAt: string; lighthouseVersion?: string;
  screenshot?: string | null; largestMedia?: MediaItem[];
}
export interface MediaItem { url: string; type: string; bytes: number }

/** Only Lighthouse's own data: image URLs are shown as screenshots. */
export const safeShot = (s: unknown) =>
  typeof s === 'string' && /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(s) ? s : null;

/** Short label for a long media URL: the file name. */
export function fileName(url: string): string {
  try {
    const name = decodeURIComponent(new URL(url).pathname.split('/').filter(Boolean).pop() ?? url);
    return name.length > 48 ? name.slice(0, 45) + '…' : name;
  } catch {
    return url.slice(0, 48);
  }
}

export function mediaHtml(items: MediaItem[] | undefined): string {
  if (!items?.length) return '';
  return `<h3>Largest images and videos</h3><ol class="media">${items
    .map((m) => `<li><a href="${esc(m.url)}" rel="noopener nofollow">${esc(fileName(m.url))}</a> <span class="small">${esc(m.type.toLowerCase())}, ${esc(kb(m.bytes))}</span></li>`)
    .join('')}</ol>`;
}
export interface Issue { fixId: string; savingsBytes: number }

/** HTML summary of an audit (all values escaped). */
export function factsHtml(f: Facts, issues: Issue[]): string {
  const types = Object.entries(f.bytesByType).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const max = types[0]?.[1] || 1;
  const green =
    f.green === true ? `<span class="ok">Verified green hosting</span>${f.greenHostedBy ? ` (${esc(f.greenHostedBy)})` : ''}`
    : f.green === false ? `<span class="bad">No verified green hosting</span>`
    : 'Hosting could not be checked';
  const limitLabel = f.isHome ? "EFWA's home-page limit of 1 g" : "EFWA's page limit of 0.35 g";
  return `
    <p><span class="grade" aria-label="Rating ${esc(f.rating)}">${esc(f.rating)}</span>
      &nbsp;<strong>${grams(f.grams)} g CO<sub>2</sub>e</strong> per page view</p>
    <p>${f.underLimit ? `<span class="ok">Under</span>` : `<span class="bad">Over</span>`} ${limitLabel}.
      ${esc(kb(f.transferBytes))} transferred in ${f.requests} requests. ${green}.</p>
    <p class="small">Measured ${esc(new Date(f.measuredAt).toLocaleString())} for <a href="${esc(f.finalUrl)}" rel="noopener nofollow">${esc(f.finalUrl)}</a> (mobile, first visit).</p>
    ${safeShot(f.screenshot) ? `<img class="shot" src="${safeShot(f.screenshot)}" alt="Screenshot of ${esc(f.finalUrl)} as loaded for the measurement" loading="lazy">` : ''}
    <h3>Where the bytes go</h3>
    <div class="bars">${types.map(([t, v]) => `<div><span>${esc(t)}</span><i style="width:${Math.max(1, (v / max) * 100).toFixed(1)}%"></i><span>${esc(kb(v))}</span></div>`).join('')}</div>
    ${mediaHtml(f.largestMedia)}
    <h3>Issues found</h3>
    ${issues.length ? `<ul>${issues.map((i) => `<li>${esc(fixTitle(i.fixId))}${i.savingsBytes > 10_240 ? `, about ${esc(kb(i.savingsBytes))} could be saved${i.fixId === 'F07' ? ' for returning visitors' : ''}` : ''}</li>`).join('')}</ul>` : '<p>No major issues found by the measurement.</p>'}`;
}

export interface PageResult { facts: Facts; issues: Issue[] }

/**
 * The same page under two addresses: the same final address after redirects,
 * or a copy of the home page (such as /home or /index) with nearly the same number
 * of requests (within 3 or 5%) and the same size within 0.1%. Other pages that merely share a
 * template are kept, even when their sizes are close.
 */
export function duplicateOf(r: PageResult, others: PageResult[]): PageResult | undefined {
  const a = r.facts;
  const root = (f: Facts) => new URL(f.finalUrl).pathname.replace(/\/+$/, '') === '';
  return others.find((o) => {
    const b = o.facts;
    if (o === r) return false;
    if (a.finalUrl === b.finalUrl) return true;
    if (!root(a) && !root(b)) return false;
    // Request counts vary a little between loads (trackers, ads), so allow a few.
    const reqs = Math.max(3, 0.05 * Math.max(a.requests, b.requests));
    return Math.abs(a.requests - b.requests) <= reqs && Math.abs(a.transferBytes - b.transferBytes) <= 0.001 * Math.max(a.transferBytes, b.transferBytes);
  });
}

export interface SiteSummary {
  pages: PageResult[];      // heaviest first
  meanGrams: number;
  rating: string;
  overLimit: number;
  totalBytes: number;
  fixes: Array<{ fixId: string; pages: number; savingsBytes: number }>;
}

const RATING_MAX: Array<[string, number]> = [['A+', 0.04], ['A', 0.079], ['B', 0.145], ['C', 0.209], ['D', 0.278], ['E', 0.359], ['F', Infinity]];
export const ratingOf = (g: number) => RATING_MAX.find(([, max]) => g <= max)![0];

/** Rank the measured pages and rate the site by its mean emissions per page view. */
export function summarise(results: PageResult[]): SiteSummary {
  const pages = [...results].sort((a, b) => b.facts.grams - a.facts.grams);
  const meanGrams = pages.reduce((s, p) => s + p.facts.grams, 0) / (pages.length || 1);
  const byFix = new Map<string, { pages: number; savingsBytes: number }>();
  for (const p of pages) for (const i of p.issues) {
    const f = byFix.get(i.fixId) ?? { pages: 0, savingsBytes: 0 };
    f.pages += 1;
    f.savingsBytes += i.savingsBytes;
    byFix.set(i.fixId, f);
  }
  return {
    pages,
    meanGrams,
    rating: ratingOf(meanGrams),
    overLimit: pages.filter((p) => !p.facts.underLimit).length,
    totalBytes: pages.reduce((s, p) => s + p.facts.transferBytes, 0),
    fixes: [...byFix].map(([fixId, v]) => ({ fixId, ...v })).sort((a, b) => b.pages - a.pages || b.savingsBytes - a.savingsBytes),
  };
}

export const pathOf = (url: string) => {
  try {
    const u = new URL(url);
    return decodeURIComponent(u.pathname + u.search) || '/';
  } catch {
    return url;
  }
};

/** HTML for the site table: rank, page, size, grams, rating, limit. */
export function siteHtml(s: SiteSummary): string {
  const host = s.pages[0] ? new URL(s.pages[0].facts.finalUrl).hostname : '';
  return `
    <p><span class="grade" aria-label="Site rating ${esc(s.rating)}">${esc(s.rating)}</span>
      &nbsp;<strong>${grams(s.meanGrams)} g CO<sub>2</sub>e</strong> per page view on average, ${s.pages.length} pages of ${esc(host)}</p>
    <p>${s.overLimit ? `<span class="bad">${s.overLimit} of ${s.pages.length} pages over</span>` : '<span class="ok">All pages under</span>'} EFWA's limits
      (1 g for a home page, 0.35 g for other pages). The site rating uses the mean of the pages measured.</p>
    <div class="scroll"><table>
      <thead><tr><th class="num">Rank</th><th>Page</th><th class="num">Size</th><th class="num">g / view</th><th>Rating</th><th>Limit</th></tr></thead>
      <tbody>${s.pages
        .map((p, i) => `<tr><td class="num">${i + 1}</td><td><a href="#page-${i + 1}">${esc(pathOf(p.facts.finalUrl))}</a></td>
          <td class="num">${esc(kb(p.facts.transferBytes))}</td><td class="num">${grams(p.facts.grams)}</td>
          <td>${esc(p.facts.rating)}</td><td>${p.facts.underLimit ? '<span class="ok">Under</span>' : '<span class="bad">Over</span>'}</td></tr>`)
        .join('')}</tbody></table></div>
    <h3>Most common issues</h3>
    ${s.fixes.length ? `<ul>${s.fixes.slice(0, 6).map((f) => `<li>${esc(fixTitle(f.fixId))}: ${f.pages} of ${s.pages.length} pages</li>`).join('')}</ul>` : '<p>No major issues found.</p>'}
    <h3>Page by page</h3>
    ${s.pages
      .map((p, i) => `<details class="page" id="page-${i + 1}"${i === 0 ? ' open' : ''}><summary>${i + 1}. ${esc(pathOf(p.facts.finalUrl))}
        <span class="small">${esc(kb(p.facts.transferBytes))}, ${grams(p.facts.grams)} g, ${esc(p.facts.rating)}</span></summary>${factsHtml(p.facts, p.issues)}</details>`)
      .join('')}`;
}
