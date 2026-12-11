import type { APIRoute } from 'astro';
import { buildPlan, fallbackPlan, getNode, type Answers } from '../../lib/adviser';
import { auditPage, AuditError } from '../../lib/audit';
import { allow, clientIp, config, json, readJson } from '../../lib/server';

export const prerender = false;

// Build the fix plan. Page facts come from the server's own (cached) audit,
// never from the browser.
export const POST: APIRoute = async ({ request, clientAddress }) => {
  if (!allow(`adv:${clientIp(request, clientAddress)}`, 60, 60 * 60 * 1000)) {
    return json({ error: 'Too many requests. Please try again later.' }, 429);
  }
  const cfg = config();
  try {
    const body = await readJson(request, 4_000);
    const answers: Answers = {};
    for (const [k, v] of Object.entries(body.answers ?? {})) {
      const node = getNode(k);
      if (node && typeof v === 'string' && v in node.options) (answers as any)[k] = v;
    }
    const { facts, issues } = await auditPage(String(body.url ?? ''), cfg.pagespeedKey || undefined);
    if (!cfg.openrouterKey) {
      return json({ facts, plan: fallbackPlan(facts, issues, answers, 'The decision model is not configured; showing measured issues only.') });
    }
    try {
      const plan = await buildPlan(facts, issues, answers, { apiKey: cfg.openrouterKey, model: cfg.jevModel });
      return json({ facts, plan });
    } catch (e) {
      console.error('plan decision failed', e);
      return json({ facts, plan: fallbackPlan(facts, issues, answers, 'The decision model was unavailable; showing measured issues only.') });
    }
  } catch (e) {
    if (e instanceof AuditError) return json({ error: e.message }, e.status);
    console.error('plan failed', e);
    return json({ error: 'The plan could not be built right now.' }, 500);
  }
};
