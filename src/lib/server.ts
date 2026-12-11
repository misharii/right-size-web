// Small helpers for the API routes: config, JSON responses, rate limits.

export function config() {
  return {
    openrouterKey: process.env.OPENROUTER_API_KEY ?? '',
    pagespeedKey: process.env.PAGESPEED_API_KEY ?? '',
    jevModel: process.env.JEV_MODEL || 'typesafe/jev-1.14',
  };
}

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

export function clientIp(request: Request, fallback: string): string {
  const fwd = request.headers.get('x-forwarded-for');
  return (fwd ? fwd.split(',')[0] : fallback).trim();
}

/** Fixed-window limiter per key. In memory: resets when the instance scales to zero. */
const windows = new Map<string, { start: number; count: number }>();

export function allow(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const w = windows.get(key);
  if (!w || now - w.start > windowMs) {
    windows.set(key, { start: now, count: 1 });
    if (windows.size > 10_000) windows.clear();
    return true;
  }
  w.count += 1;
  return w.count <= limit;
}

export async function readJson(request: Request, maxBytes = 32_000): Promise<any> {
  const text = await request.text();
  if (text.length > maxBytes) throw new Error('Request too large');
  return JSON.parse(text || '{}');
}
