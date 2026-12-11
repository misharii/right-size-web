// The adviser (paper, Section 7.1 and Appendix F).
// Measurement is deterministic; Jev only chooses among reviewed options and
// fixes; every sentence shown to the visitor comes from the fix library or
// the question tree. Nothing is generated.
import library from '../data/fixes.json';
import tree from '../data/tree.json';
import type { Issue, PageFacts } from './audit';
import { asChoice, asNoul, asScore, decide, type Question, type Usage } from './jev';
import { gramsForBytes } from './swdm';

export const CONFIDENCE_THRESHOLD = 0.6;
export const APPLIES_THRESHOLD = 0.5;

export type NodeId = 'maintainer' | 'hosting' | 'traffic' | 'test_copies';
export type Answers = Partial<Record<NodeId, string>>;

type Fix = (typeof library.fixes)[number];
export interface TreeNode {
  id: string;
  question: string;
  placeholder: string;
  clarify: string;
  skipIf?: string;
  options: Record<string, string>;
  labels: Record<string, string>;
}

export const NODES = tree.nodes as unknown as TreeNode[];

export function getNode(id: string): TreeNode | undefined {
  return NODES.find((n) => n.id === id);
}

export interface JevConfig {
  apiKey: string;
  model?: string;
}

export interface NodeDecision {
  node: NodeId;
  option: string | null;
  confidence: number;
  probabilities: Record<string, number>;
  clarify: boolean;
  usage: Usage;
  model: string;
}

/** Match a free-text answer to one option of a question node. */
export async function decideNode(nodeId: string, text: string, jev: JevConfig): Promise<NodeDecision> {
  const node = getNode(nodeId);
  if (!node) throw new Error('Unknown question');
  const answer = String(text ?? '').trim().slice(0, 600);
  const r = await decide(
    { question: node.question, visitor_answer: answer },
    {
      option: {
        type: 'choice',
        instructions: `A visitor was asked: "${node.question}". Which option best matches the visitor's answer?`,
        criteria: node.options,
      },
    },
    jev,
  );
  const d = asChoice(r.answers.option);
  const confidence = d?.confidence ?? 0;
  const option = d?.choice && d.choice in node.options ? d.choice : null;
  return {
    node: node.id as NodeId,
    option,
    confidence,
    probabilities: d?.probabilities ?? {},
    clarify: !option || confidence < CONFIDENCE_THRESHOLD,
    usage: r.usage,
    model: r.model,
  };
}

export interface PlanItem {
  id: string;
  title: string;
  why: string;
  how: string;
  who: string;
  effort: string;
  impact: string;
  scope: 'page' | 'idle';
  applies: number | null;
  priority: number | null;
  savingsBytes: number;
  savingsGrams: number;
  sources: string[];
}

export interface Plan {
  items: PlanItem[];
  decided: boolean;
  usage: Usage | null;
  model: string | null;
  note: string | null;
}

function label(nodeId: NodeId, option: string | undefined): string | undefined {
  const node = getNode(nodeId);
  return option && node ? node.labels[option] : undefined;
}

function whoFor(fix: Fix, answers: Answers): string {
  const roles = fix.roles.map((r) => (library.roles as Record<string, string>)[r]).join(', ');
  const technical = fix.roles.some((r) => r === 'developer' || r === 'it');
  if (technical && answers.maintainer === 'agency') return `${roles}: ask your agency or supplier`;
  if (technical && answers.maintainer === 'platform') return `${roles}: ask your platform or CMS provider`;
  if (technical && answers.maintainer === 'content_team') return `${roles}: you may need outside help`;
  return roles;
}

/** Candidate fixes: page fixes with a measured issue, plus hosting and idle fixes. */
export function candidates(facts: PageFacts, issues: Issue[], answers: Answers): Fix[] {
  const withIssue = new Set(issues.map((i) => i.fixId));
  return library.fixes.filter((f) => {
    if (f.id === 'F10') return facts.green !== true;
    if (f.id === 'F15') return true;
    if (f.scope === 'idle') return !(f.id === 'F13' && answers.test_copies === 'managed');
    return withIssue.has(f.id);
  });
}

function stateFor(facts: PageFacts, issues: Issue[], answers: Answers) {
  return {
    page: {
      address: facts.finalUrl,
      is_home_page: facts.isHome,
      data_transfer_kb: Math.round(facts.transferBytes / 1024),
      requests: facts.requests,
      kb_by_type: Object.fromEntries(Object.entries(facts.bytesByType).map(([k, v]) => [k, Math.round(v / 1024)])),
      grams_co2e_per_view: Number(facts.grams.toFixed(3)),
      efwa_limit_grams: facts.efwaLimit,
      verified_green_hosting: facts.green,
      median_web_page_kb: 2400,
    },
    measured_issues: issues.map((i) => ({
      fix: library.fixes.find((f) => f.id === i.fixId)?.title,
      estimated_savings_kb: Math.round(i.savingsBytes / 1024),
    })),
    visitor_answers: {
      maintained_by: label('maintainer', answers.maintainer) ?? 'not answered',
      hosting: facts.green === true ? 'verified green hosting' : (label('hosting', answers.hosting) ?? 'not answered'),
      traffic_pattern: label('traffic', answers.traffic) ?? 'not answered',
      test_copies: label('test_copies', answers.test_copies) ?? 'not answered',
    },
  };
}

const PRIORITY_RUBRIC = [
  'Low priority: a small benefit for this site',
  'Medium priority: a clear benefit for this site',
  'High priority: one of the largest reductions available for this site',
];

function toItem(fix: Fix, issue: Issue | undefined, answers: Answers, green: boolean, applies: number | null, priority: number | null): PlanItem {
  const savingsBytes = issue?.savingsBytes ?? 0;
  return {
    id: fix.id,
    title: fix.title,
    why: fix.why,
    how: fix.how,
    who: whoFor(fix, answers),
    effort: fix.effort,
    impact: fix.impact,
    scope: fix.scope as 'page' | 'idle',
    applies,
    priority,
    savingsBytes,
    savingsGrams: gramsForBytes(savingsBytes, green),
    sources: fix.sources,
  };
}

function rank(items: PlanItem[]): PlanItem[] {
  const w = (i: PlanItem) => library.fixes.find((f) => f.id === i.id)!.weight;
  const value = (i: PlanItem) =>
    i.id === 'F15' ? -1 : (i.applies ?? 1) * w(i) * (1 + (i.priority ?? 1) / 2) + Math.min(i.savingsBytes / 500_000, 2);
  return [...items].sort((a, b) => value(b) - value(a));
}

/** Rule-only plan, used when the decision model is unavailable. */
export function fallbackPlan(facts: PageFacts, issues: Issue[], answers: Answers, note: string): Plan {
  const items = candidates(facts, issues, answers)
    .filter((f) => f.scope === 'page' || f.id === 'F10')
    .map((f) => toItem(f, issues.find((i) => i.fixId === f.id), answers, facts.green === true, null, null));
  return { items: rank(items), decided: false, usage: null, model: null, note };
}

export async function buildPlan(facts: PageFacts, issues: Issue[], answers: Answers, jev: JevConfig): Promise<Plan> {
  const fixes = candidates(facts, issues, answers);
  const questions: Record<string, Question> = {};
  for (const f of fixes) {
    questions[`applies_${f.id}`] = {
      type: 'noul',
      instructions: `Using the measured page facts and the visitor's answers: ${f.applies}`,
    };
    questions[`priority_${f.id}`] = {
      type: 'score',
      instructions: `How high a priority is this fix for this site: "${f.title}"? Consider the measured savings, the hosting and traffic answers, and who maintains the site.`,
      criteria: PRIORITY_RUBRIC,
    };
  }
  const r = await decide(stateFor(facts, issues, answers), questions, jev);
  const items: PlanItem[] = [];
  for (const f of fixes) {
    const applies = asNoul(r.answers[`applies_${f.id}`])?.noul ?? null;
    const priority = asScore(r.answers[`priority_${f.id}`])?.score ?? null;
    const keep = f.id === 'F15' || applies === null || applies >= APPLIES_THRESHOLD;
    if (keep) items.push(toItem(f, issues.find((i) => i.fixId === f.id), answers, facts.green === true, applies, priority));
  }
  return { items: rank(items), decided: true, usage: r.usage, model: r.model, note: null };
}
