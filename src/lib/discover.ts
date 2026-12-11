// Site mode: find a small, representative set of pages to measure.
// Sources, in order: the home page's own links (what visitors see first),
// then the sitemap. Only public addresses on the same site are fetched.
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { AuditError, normalizeUrl } from './audit';

export const MAX_PAGES = 10;

export interface Discovery {
  home: string;
  pages: string[];
  /** Further candidates, measured in place of pages that turn out to be duplicates. */
  spare: string[];
  /** Same-site pages found before the cap was applied. */
  found: number;
  sources: string[];
  /** True when the site refused or could not serve its home page and sitemap to us. */
  blocked: boolean;
}

/** True for loopback, private, link-local, CGNAT, multicast and reserved ranges. */
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v.startsWith('::ffff:')) return isPrivateAddress(v.slice(7));
    return v === '::' || v === '::1' || /^(fc|fd|fe[89ab]|ff)/.test(v) || v.startsWith('64:ff9b:') || v.startsWith('2001:db8');
  }
  const [a, b] = ip.split('.').map(Number);
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19))
  );
}

async function assertPublic(url: URL) {
  const find = () => lookup(url.hostname, { all: true }).catch(() => [] as Array<{ address: string }>);
  let addrs = await find();
  if (!addrs.length) addrs = await find(); // one retry: lookups occasionally fail
  if (!addrs.length) throw new AuditError('The site could not be found. Check the address.', 422);
  if (addrs.some((a) => isPrivateAddress(a.address))) throw new AuditError('Enter the public address of a website.');
}

/** GET a public URL as text, following up to 4 redirects, each one checked. */
async function fetchText(start: string, maxBytes = 3_000_000): Promise<{ url: URL; text: string; type: string } | null> {
  let url = normalizeUrl(start);
  for (let hop = 0; hop < 5; hop++) {
    await assertPublic(url);
    const res = await fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
      headers: { 'User-Agent': 'Right-Size/1.0 (+https://right-size.cloud.run/methodology)', Accept: 'text/html,application/xml,text/xml,text/plain' },
    }).catch(() => null);
    if (!res) return null;
    const loc = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && loc) {
      url = normalizeUrl(new URL(loc, url).href);
      continue;
    }
    if (!res.ok || !res.body) return null;
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (size < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.length;
    }
    await reader.cancel().catch(() => {});
    const text = new TextDecoder().decode(Buffer.concat(chunks));
    return { url, text, type: res.headers.get('content-type') ?? '' };
  }
  return null;
}

const SKIP_EXT = /\.(pdf|docx?|xlsx?|pptx?|zip|rar|7z|gz|jpe?g|png|gif|webp|avif|svg|ico|mp[34]|webm|mov|avi|xml|rss|json|txt|css|js|ics|csv)$/i;
const SKIP_PATH = /(\/wp-(admin|login|json)|login|signin|logout|\/sso\b|\/cart|\/checkout|\/feed\/?$|\/search|\/cdn-cgi\/|\/tag\/|\/author\/|\/print\/|\/share)/i;

const siteKey = (host: string) => host.toLowerCase().replace(/^www\./, '');

/** A same-site page URL without query or fragment, or null. */
function pageUrl(raw: string, base: URL): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim().replace(/&amp;/g, '&'), base);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol) || siteKey(u.hostname) !== siteKey(base.hostname)) return null;
  if (SKIP_EXT.test(u.pathname) || SKIP_PATH.test(u.pathname)) return null;
  u.hash = '';
  u.search = '';
  u.protocol = base.protocol;
  u.hostname = base.hostname;
  if (u.pathname.length > 1) u.pathname = u.pathname.replace(/\/+$/, '');
  return u.href;
}

const pathKey = (href: string) => {
  const p = new URL(href).pathname.toLowerCase().replace(/\/+$/, '');
  return p || '/';
};

export function linksIn(html: string, base: URL): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/<a\b[^>]*?\bhref\s*=\s*["']([^"'#][^"']*)["']/gi)) {
    const u = pageUrl(m[1], base);
    if (u) out.push(u);
  }
  return out;
}

export function locsIn(xml: string): string[] {
  return [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/gi)].map((m) => m[1]);
}

async function sitemapUrls(base: URL): Promise<string[]> {
  const candidates = new Set<string>();
  const robots = await fetchText(new URL('/robots.txt', base).href, 200_000).catch(() => null);
  for (const m of robots?.text.matchAll(/^\s*sitemap:\s*(\S+)/gim) ?? []) candidates.add(m[1]);
  candidates.add(new URL('/sitemap.xml', base).href);
  const pages: string[] = [];
  let fetched = 0;
  const queue = [...candidates].slice(0, 3);
  while (queue.length && fetched < 5 && pages.length < 2000) {
    const doc = await fetchText(queue.shift()!).catch(() => null);
    fetched++;
    if (!doc || !/<(urlset|sitemapindex)\b/i.test(doc.text)) continue;
    const locs = locsIn(doc.text);
    if (/<sitemapindex\b/i.test(doc.text)) queue.push(...locs.slice(0, 3));
    else for (const l of locs) {
      const u = pageUrl(l, base);
      if (u) pages.push(u);
    }
  }
  return pages;
}

/**
 * Pick up to `max` pages: the home page, then the shallowest pages, at most
 * two per top-level section so the sample covers different templates.
 */
export function selectPages(home: string, candidates: string[], max = MAX_PAGES): string[] {
  const seen = new Set([pathKey(home)]);
  const unique: Array<{ href: string; depth: number; order: number }> = [];
  candidates.forEach((href, order) => {
    const k = pathKey(href);
    if (seen.has(k)) return;
    seen.add(k);
    unique.push({ href, depth: k.split('/').filter(Boolean).length, order });
  });
  unique.sort((a, b) => a.depth - b.depth || a.order - b.order);
  const perSection = new Map<string, number>();
  const picked = [home];
  for (const pass of [2, Infinity]) {
    for (const c of unique) {
      if (picked.length >= max) break;
      if (picked.includes(c.href)) continue;
      const section = pathKey(c.href).split('/')[1] ?? '';
      const n = perSection.get(section) ?? 0;
      if (n >= pass) continue;
      perSection.set(section, n + 1);
      picked.push(c.href);
    }
  }
  return picked;
}

export async function discoverPages(input: string, max = MAX_PAGES): Promise<Discovery> {
  const start = normalizeUrl(input);
  let homeDoc = await fetchText(new URL('/', start).href);
  // Some sites still serve only plain HTTP.
  if (!homeDoc && start.protocol === 'https:') homeDoc = await fetchText(new URL('/', start).href.replace(/^https:/, 'http:'));
  const homeUrl = homeDoc?.url ?? new URL('/', start);
  const home = pageUrl(homeUrl.href, homeUrl) ?? homeUrl.href;
  const sources: string[] = [];
  const fromLinks = homeDoc && /html/i.test(homeDoc.type) ? linksIn(homeDoc.text, homeUrl) : [];
  if (fromLinks.length) sources.push('home-page links');
  const fromSitemap = await sitemapUrls(homeUrl).catch(() => []);
  if (fromSitemap.length) sources.push('sitemap');
  // Start from the address entered if it is a sub-page.
  const entered = pageUrl(start.href, homeUrl);
  const all = [...(entered && entered !== home ? [entered] : []), ...fromLinks, ...fromSitemap];
  const found = new Set(all.map(pathKey).concat(pathKey(home))).size;
  const picked = selectPages(home, all, max + 5);
  return { home, pages: picked.slice(0, max), spare: picked.slice(max), found, sources, blocked: !homeDoc && !fromSitemap.length };
}
