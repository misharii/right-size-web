import type { APIRoute } from 'astro';
import { auditPage, AuditError } from '../../lib/audit';
import { allow, clientIp, config, json, readJson } from '../../lib/server';

export const prerender = false;

export const POST: APIRoute = async ({ request, clientAddress }) => {
  if (!allow(`audit:${clientIp(request, clientAddress)}`, 60, 60 * 60 * 1000)) {
    return json({ error: 'Too many audits from this address. Please try again later.' }, 429);
  }
  try {
    const body = await readJson(request);
    const result = await auditPage(String(body.url ?? ''), config().pagespeedKey || undefined);
    return json(result);
  } catch (e) {
    if (e instanceof AuditError) return json({ error: e.message }, e.status);
    console.error('audit failed', e);
    return json({ error: 'The page could not be measured right now.' }, 500);
  }
};
