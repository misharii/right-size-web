// The audit: a deterministic measurement of one page (paper, Appendix E).
// Lighthouse runs on Google's side (PageSpeed Insights API), so this service
// never hosts a headless browser. Emissions use CO2.js / SWDM v4.
import library from '../data/fixes.json';
import { gramsForBytes, ratingFor, EFWA_PAGE_LIMIT, EFWA_HOME_LIMIT } from './swdm';

export interface Issue {
  fixId: string;
  audits: string[];
  savingsBytes: number;
}

/** A large image or video on the page, for the report's "biggest media" list. */
export interface MediaItem {
  url: string;
  type: string;
  bytes: number;
}

export interface PageFacts {
  url: string;
  finalUrl: string;
  host: string;
  isHome: boolean;
  transferBytes: number;
  requests: number;
  bytesByType: Record<string, number>;
  grams: number;
  rating: string;
  efwaLimit: number;
  underLimit: boolean;
  green: boolean | null;
  greenHostedBy: string | null;
  lighthouseVersion: string;
  measuredAt: string;
  /** Lighthouse's final screenshot of the page (a small data: URL), if any. */
  screenshot: string | null;
  /** The largest images and videos, heaviest first. */
  largestMedia: MediaItem[];
}

export interface AuditResult {
  facts: PageFacts;
  issues: Issue[];
}

/**
 * Drop credentials from a third-party URL before it is stored or shown: pages
 * embed API keys and signed tokens in image URLs (for example Google Maps
 * tiles), and republishing them trips secret scanners.
 */
export function redactUrl(raw: string): string {
  try {
    const u = new URL(raw);
    for (const name of [...u.searchParams.keys()]) {
      if (/key|token|sig|signature|auth|secret|session|password|credential|policy/i.test(name)) u.searchParams.set(name, 'REDACTED');
    }
    return u.href.replace(/AIza[0-9A-Za-z_-]{35}/g, 'REDACTED');
  } catch {
    return raw.replace(/AIza[0-9A-Za-z_-]{35}/g, 'REDACTED');
  }
}

export class AuditError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

/** Accept a bare domain or http(s) URL of a public site. */
export function normalizeUrl(input: string): URL {
  const raw = String(input ?? '').trim();
  if (!raw || raw.length > 2048) throw new AuditError('Enter a website address.');
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new AuditError('That does not look like a website address.');
  }
  if (!/^https?:$/.test(url.protocol)) throw new AuditError('Only http and https addresses can be audited.');
  const h = url.hostname;
  if (!h.includes('.') || /^(localhost|.*\.local|.*\.internal)$/i.test(h) || /^[\d.]+$/.test(h) || h.includes(':')) {
    throw new AuditError('Enter the public address of a website.');
  }
  url.hash = '';
  return url;
}

type Audits = Record<string, any>;

function savingsOf(a: any): number {
  const d = a?.details ?? {};
  if (typeof d.overallSavingsBytes === 'number') return d.overallSavingsBytes;
  if (typeof d.debugData?.wastedBytes === 'number') return d.debugData.wastedBytes;
  if (Array.isArray(d.items)) return d.items.reduce((s: number, i: any) => s + (Number(i?.wastedBytes) || 0), 0);
  return 0;
}

function failed(a: any): boolean {
  return a && typeof a.score === 'number' && a.score < 0.9;
}

/** Map failed Lighthouse audits and page facts to fixes in the library. */
export function findIssues(audits: Audits, bytesByType: Record<string, number>, transferBytes: number): Issue[] {
  const issues: Issue[] = [];
  for (const fix of library.fixes) {
    const hit = fix.audits.filter((id) => failed(audits[id]));
    let savings = hit.reduce((s, id) => s + savingsOf(audits[id]), 0);
    let found = hit.length > 0;
    if (fix.id === 'F02' && (bytesByType.Media ?? 0) > 0) {
      found = true;
      savings += bytesByType.Media;
    }
    // Fonts: two subsetted WOFF2 weights fit in about 100 KB; the rest is the estimated saving.
    if (fix.id === 'F05' && (bytesByType.Font ?? 0) > 150_000) {
      found = true;
      savings = Math.max(savings, (bytesByType.Font ?? 0) - 100_000);
    }
    // A budget keeps pages light but saves nothing by itself; counting the
    // bytes above 1.5 MB would double-count the other fixes.
    if (fix.id === 'F09' && transferBytes > 1_500_000) found = true;
    if (found) issues.push({ fixId: fix.id, audits: hit, savingsBytes: Math.round(savings) });
  }
  return issues;
}

async function runPageSpeed(url: string, apiKey: string | undefined): Promise<Audits & { _lh: any }> {
  const q = new URLSearchParams({ url, strategy: 'mobile', category: 'performance' });
  if (apiKey) q.set('key', apiKey);
  const res = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${q}`, {
    signal: AbortSignal.timeout(90_000),
  });
  const body = (await res.json().catch(() => ({}))) as any;
  if (!res.ok || body.error) {
    const msg = String(body?.error?.message ?? '');
    if (res.status === 429) throw new AuditError('The measuring service is busy. Please try again in a minute.', 503);
    if (/FAILED_DOCUMENT_REQUEST|ERRORED_DOCUMENT_REQUEST|DNS|NOT_HTML|unable to resolve/i.test(msg)) {
      throw new AuditError('The page could not be loaded. Check the address and that the site is public.', 422);
    }
    throw new AuditError('The page could not be measured right now.', 502);
  }
  return body.lighthouseResult;
}

async function greenCheck(host: string): Promise<{ green: boolean | null; by: string | null }> {
  try {
    const res = await fetch(`https://api.thegreenwebfoundation.org/api/v3/greencheck/${encodeURIComponent(host)}`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return { green: null, by: null };
    const b = (await res.json()) as any;
    return { green: Boolean(b.green), by: b.hosted_by ?? null };
  } catch {
    return { green: null, by: null };
  }
}

const cache = new Map<string, { at: number; result: AuditResult }>();
const TTL = 60 * 60 * 1000;

export async function auditPage(input: string, apiKey?: string): Promise<AuditResult & { cached: boolean }> {
  const url = normalizeUrl(input);
  const key = url.href;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return { ...hit.result, cached: true };

  // Some sites still serve only plain HTTP: retry once without TLS if HTTPS fails to load.
  const measure = async () => {
    try {
      return await runPageSpeed(url.href, apiKey);
    } catch (e) {
      if (!(e instanceof AuditError) || e.status !== 422 || url.protocol !== 'https:') throw e;
      return await runPageSpeed(url.href.replace(/^https:/, 'http:'), apiKey);
    }
  };
  const [lh, gc] = await Promise.all([measure(), greenCheck(url.hostname)]);
  const audits: Audits = lh.audits ?? {};
  const items: any[] = audits['network-requests']?.details?.items ?? [];
  const bytesByType: Record<string, number> = {};
  for (const r of items) {
    const t = String(r.resourceType ?? 'Other');
    bytesByType[t] = (bytesByType[t] ?? 0) + (Number(r.transferSize) || 0);
  }
  const transferBytes = Number(audits['total-byte-weight']?.numericValue) || items.reduce((s, r) => s + (Number(r.transferSize) || 0), 0);
  // Videos often arrive in several range requests: add them up per file.
  const media = new Map<string, MediaItem>();
  for (const r of items) {
    if ((r.resourceType !== 'Image' && r.resourceType !== 'Media') || !/^https?:/.test(String(r.url))) continue;
    const url = redactUrl(String(r.url)).slice(0, 2048);
    const m = media.get(url) ?? { url, type: String(r.resourceType), bytes: 0 };
    m.bytes += Number(r.transferSize) || 0;
    media.set(url, m);
  }
  const largestMedia = [...media.values()].filter((m) => m.bytes > 0).sort((a, b) => b.bytes - a.bytes).slice(0, 5);
  const shot = audits['final-screenshot']?.details?.data;
  const screenshot = typeof shot === 'string' && /^data:image\/(jpeg|webp|png);base64,/.test(shot) && shot.length < 400_000 ? shot : null;
  const finalUrl = new URL(lh.finalDisplayedUrl ?? lh.finalUrl ?? url.href);
  // The root, a language home such as /en, /ar or /pt-br, or index.html.
  const isHome = finalUrl.pathname.replace(/\/([a-z]{2}(-[a-z]{2})?|index\.\w+)?\/?$/i, '') === '';
  const grams = gramsForBytes(transferBytes);
  const efwaLimit = isHome ? EFWA_HOME_LIMIT : EFWA_PAGE_LIMIT;

  const result: AuditResult = {
    facts: {
      url: url.href,
      finalUrl: finalUrl.href,
      host: finalUrl.hostname,
      isHome,
      transferBytes,
      requests: items.length,
      bytesByType,
      grams,
      rating: ratingFor(grams),
      efwaLimit,
      underLimit: grams < efwaLimit,
      green: gc.green,
      greenHostedBy: gc.by,
      lighthouseVersion: String(lh.lighthouseVersion ?? ''),
      measuredAt: new Date().toISOString(),
      screenshot,
      largestMedia,
    },
    issues: findIssues(audits, bytesByType, transferBytes),
  };
  cache.set(key, { at: Date.now(), result });
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  return { ...result, cached: false };
}
