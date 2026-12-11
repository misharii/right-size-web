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
    <h3>Where the bytes go</h3>
    <div class="bars">${types.map(([t, v]) => `<div><span>${esc(t)}</span><i style="width:${Math.max(1, (v / max) * 100).toFixed(1)}%"></i><span>${esc(kb(v))}</span></div>`).join('')}</div>
    <h3>Issues found</h3>
    ${issues.length ? `<ul>${issues.map((i) => `<li>${esc(fixTitle(i.fixId))}${i.savingsBytes > 10_240 ? `, about ${esc(kb(i.savingsBytes))} could be saved${i.fixId === 'F07' ? ' for returning visitors' : ''}` : ''}</li>`).join('')}</ul>` : '<p>No major issues found by the measurement.</p>'}`;
}
