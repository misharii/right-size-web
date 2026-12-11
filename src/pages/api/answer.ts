import type { APIRoute } from 'astro';
import { decideNode, getNode } from '../../lib/adviser';
import { allow, clientIp, config, json, readJson } from '../../lib/server';

export const prerender = false;

// Match one free-text answer to one option of a question node.
export const POST: APIRoute = async ({ request, clientAddress }) => {
  if (!allow(`adv:${clientIp(request, clientAddress)}`, 60, 60 * 60 * 1000)) {
    return json({ error: 'Too many requests. Please try again later.' }, 429);
  }
  const cfg = config();
  if (!cfg.openrouterKey) return json({ error: 'The adviser is not configured.' }, 503);
  try {
    const body = await readJson(request, 4_000);
    if (!getNode(String(body.node))) return json({ error: 'Unknown question.' }, 400);
    const text = String(body.text ?? '').trim();
    if (!text) return json({ error: 'Please type an answer or pick an option.' }, 400);
    const d = await decideNode(String(body.node), text, { apiKey: cfg.openrouterKey, model: cfg.jevModel });
    return json(d);
  } catch (e) {
    console.error('answer failed', e);
    return json({ error: 'The adviser could not read that answer. Please pick an option instead.' }, 502);
  }
};
