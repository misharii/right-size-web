import type { APIRoute } from 'astro';
import { buildPlan, cleanAnswers } from '../../lib/adviser';
import { auditPage, AuditError } from '../../lib/audit';
import { allow, clientIp, config, json, readJson } from '../../lib/server';

export const prerender = false;

// Build the fix plan from published rules. Page facts come from the server's
// own (cached) audit, never from the browser.
export const POST: APIRoute = async ({ request, clientAddress }) => {
  if (!allow(`adv:${clientIp(request, clientAddress)}`, 60, 60 * 60 * 1000)) {
    return json({ error: 'Too many requests. Please try again later.' }, 429);
  }
  const cfg = config();
  try {
    const body = await readJson(request, 4_000);
    const answers = cleanAnswers(body?.answers);
    const { facts, issues } = await auditPage(String(body?.url ?? ''), cfg.pagespeedKey || undefined);
    return json({ facts, plan: buildPlan(facts, issues, answers) });
  } catch (e) {
    if (e instanceof AuditError) return json({ error: e.message }, e.status);
    console.error('plan failed', e);
    return json({ error: 'The plan could not be built right now.' }, 500);
  }
};
