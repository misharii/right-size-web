import type { APIRoute } from 'astro';
import { AuditError } from '../../lib/audit';
import { discoverPages } from '../../lib/discover';
import { allow, clientIp, json, readJson } from '../../lib/server';

export const prerender = false;

/** Site mode, step 1: list the pages to measure (each is then sent to /api/audit). */
export const POST: APIRoute = async ({ request, clientAddress }) => {
  if (!allow(`pages:${clientIp(request, clientAddress)}`, 10, 60 * 60 * 1000)) {
    return json({ error: 'Too many site measurements from this address. Please try again later.' }, 429);
  }
  try {
    const body = await readJson(request);
    return json(await discoverPages(String(body.url ?? '')));
  } catch (e) {
    if (e instanceof AuditError) return json({ error: e.message }, e.status);
    console.error('discover failed', e);
    return json({ error: 'The pages of this site could not be listed right now.' }, 500);
  }
};
