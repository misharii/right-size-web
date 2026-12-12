// The adviser (paper, Section 7.1 and Appendix F).
// Fully deterministic: page fixes come from measured issues, hosting and idle
// fixes from the visitor's answers to four multiple-choice questions, using the
// published rules below. Every sentence shown comes from the fix library or the
// question tree. No model is called.
import library from '../data/fixes.json';
import tree from '../data/tree.json';
import type { Issue, PageFacts } from './audit';
import { gramsForBytes } from './swdm';

export type NodeId = 'maintainer' | 'hosting' | 'traffic' | 'test_copies';
export type Answers = Partial<Record<NodeId, string>>;

type Fix = (typeof library.fixes)[number];
export interface TreeNode {
  id: string;
  question: string;
  skipIf?: string;
  options: Record<string, string>;
  labels: Record<string, string>;
}

export const NODES = tree.nodes as unknown as TreeNode[];

export function getNode(id: string): TreeNode | undefined {
  return NODES.find((n) => n.id === id);
}

/** Keep only answers that name a real option of a real question. */
export function cleanAnswers(raw: unknown): Answers {
  const answers: Answers = {};
  if (!raw || typeof raw !== 'object') return answers;
  for (const [k, v] of Object.entries(raw)) {
    const node = getNode(k);
    if (node && typeof v === 'string' && Object.hasOwn(node.options, v)) answers[k as NodeId] = v;
  }
  return answers;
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
  because: string;
  savingsBytes: number;
  savingsGrams: number;
  sources: string[];
}

export interface Plan {
  items: PlanItem[];
}

function label(nodeId: NodeId, option: string | undefined): string {
  const node = getNode(nodeId);
  return (option && node?.labels[option]) || 'not answered';
}

function whoFor(fix: Fix, answers: Answers): string {
  const roles = fix.roles.map((r) => (library.roles as Record<string, string>)[r]).join(', ');
  const technical = fix.roles.some((r) => r === 'developer' || r === 'it');
  if (technical && answers.maintainer === 'agency') return `${roles}: ask your agency or supplier`;
  if (technical && answers.maintainer === 'platform') return `${roles}: ask your platform or CMS provider`;
  if (technical && answers.maintainer === 'content_team') return `${roles}: you may need outside help`;
  return roles;
}

const VARIABLE_TRAFFIC = new Set(['working_hours', 'event_peaks', 'very_low']);

/**
 * Hosting and idle-capacity rules (paper, Appendix F, Table "Decision rules").
 * Returns the reason a fix applies, or null when it does not.
 */
export function idleRule(id: string, facts: Pick<PageFacts, 'green'>, a: Answers): string | null {
  // Servers the organisation controls: not shared hosting, not a managed platform.
  const ownsServers = a.hosting !== 'shared' && a.maintainer !== 'platform';
  switch (id) {
    case 'F10':
      return facts.green === true ? null : 'The Green Web Foundation could not verify green hosting for this site.';
    case 'F11':
      return ownsServers && VARIABLE_TRAFFIC.has(a.traffic ?? '')
        ? `Traffic is “${label('traffic', a.traffic)}”, so fixed capacity sized for the peak sits idle much of the time.`
        : null;
    case 'F12':
      return ownsServers && (a.traffic === 'very_low' || a.traffic === 'event_peaks')
        ? `Traffic is “${label('traffic', a.traffic)}”, so the site could scale to zero between visits.`
        : null;
    case 'F13':
      return a.test_copies === 'always_on' || a.test_copies === 'unknown'
        ? `Test copies: “${label('test_copies', a.test_copies)}”. Check for copies that run outside working hours.`
        : null;
    case 'F14':
      return a.hosting === 'on_premise' || a.hosting === 'unknown' || a.traffic === 'very_low'
        ? 'Own or unknown servers and low-traffic sites are where forgotten, unused servers are most often found.'
        : null;
    case 'F15':
      return 'Re-auditing keeps improvements in place.';
    default:
      return null;
  }
}

function toItem(fix: Fix, issue: Issue | undefined, answers: Answers, because: string): PlanItem {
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
    because,
    savingsBytes,
    savingsGrams: gramsForBytes(savingsBytes),
    sources: fix.sources,
  };
}

/** Rank by the library's impact weight plus measured savings (capped); F15 last. */
function rank(items: PlanItem[]): PlanItem[] {
  const w = (i: PlanItem) => library.fixes.find((f) => f.id === i.id)!.weight;
  const value = (i: PlanItem) => (i.id === 'F15' ? -1 : w(i) + Math.min(i.savingsBytes / 500_000, 2));
  return [...items].sort((a, b) => value(b) - value(a));
}

export function buildPlan(facts: PageFacts, issues: Issue[], answers: Answers): Plan {
  const items: PlanItem[] = [];
  for (const f of library.fixes) {
    const issue = issues.find((i) => i.fixId === f.id);
    const because =
      f.scope === 'page' && f.id !== 'F15'
        ? issue
          ? 'Found in the measurement of this page.'
          : null
        : idleRule(f.id, facts, answers);
    if (because) items.push(toItem(f, issue, answers, because));
  }
  return { items: rank(items) };
}
