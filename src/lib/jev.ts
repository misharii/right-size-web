// Client for Jev (TypeSafe's System One decision model) through OpenRouter's
// Decisions API. Jev answers typed questions with probabilities; it never
// generates text. Docs: https://openrouter.ai/docs/guides/features/decisions

const ENDPOINT = 'https://openrouter.ai/api/alpha/decisions';

export type Question =
  | { type: 'noul'; instructions: string; criteria?: { true: string; false: string } }
  | { type: 'choice'; instructions: string; criteria: Record<string, string> }
  | { type: 'score'; instructions: string; criteria: string[] };

export type Decision =
  | { type: 'noul'; noul: number; confidence?: number }
  | { type: 'choice'; choice: string; probabilities?: Record<string, number>; confidence?: number }
  | { type: 'score'; score: number; probabilities?: Record<string, number>; confidence?: number }
  | { type: 'refusal' };

export interface Usage {
  input_tokens: number;
  output_tokens: number;
  cost?: number;
}

export interface DecisionResult {
  model: string;
  answers: Record<string, Decision | undefined>;
  usage: Usage;
}

export class JevError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function decide(
  state: unknown,
  questions: Record<string, Question>,
  opts: { apiKey: string; model?: string; timeoutMs?: number },
): Promise<DecisionResult> {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { Authorization: `Bearer ${opts.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: opts.model ?? 'typesafe/jev-1.14', state, questions }),
    signal: AbortSignal.timeout(opts.timeoutMs ?? 20_000),
  });
  const body = (await res.json().catch(() => ({}))) as any;
  if (!res.ok || body.error) {
    throw new JevError(body?.error?.message ?? `Decisions API returned ${res.status}`, res.status);
  }
  return { model: body.model, answers: body.answers ?? {}, usage: body.usage ?? { input_tokens: 0, output_tokens: 0 } };
}

/** A refusal, a missing key or an unexpected type means "not answered". */
export function asChoice(d: Decision | undefined) {
  return d && d.type === 'choice' ? d : undefined;
}
export function asNoul(d: Decision | undefined) {
  return d && d.type === 'noul' ? d : undefined;
}
export function asScore(d: Decision | undefined) {
  return d && d.type === 'score' ? d : undefined;
}
