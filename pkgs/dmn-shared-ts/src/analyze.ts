import type { DecisionInput } from './evaluate';
import { ruleOutput } from './evaluate';
import type { FeelValue } from './feel';
import { matches, walkTree } from './feel';
import type { DmnDecision, DmnRule } from './model';
import type { InputClass } from './partition';
import { inputClasses } from './partition';

export type Region = Readonly<Record<string, string>>;

export type Gap = {
  readonly input: DecisionInput;
  readonly region: Region;
};

export type Overlap = {
  readonly input: DecisionInput;
  readonly region: Region;
  readonly rules: readonly string[];
};

type Verdict = 'report' | 'prune' | 'descend';

type Explore = {
  readonly decision: DmnDecision;
  readonly classes: readonly (readonly InputClass[])[];
  readonly judge: (rules: readonly DmnRule[], complete: boolean) => Verdict;
  readonly report: (
    picks: readonly InputClass[],
    rules: readonly DmnRule[]
  ) => void;
};

export function gaps(decision: DmnDecision): Gap[] {
  const found: Gap[] = [];
  explore(decision, {
    judge: (rules, complete) =>
      rules.length === 0 ? 'report' : complete ? 'prune' : 'descend',
    report: (picks) => found.push(witness(decision, picks)),
  });
  return found;
}

export function overlaps(decision: DmnDecision): Overlap[] {
  if (decision.hitPolicy === 'FIRST' || decision.hitPolicy === 'PRIORITY') {
    return [];
  }
  const settled =
    decision.hitPolicy === 'ANY'
      ? (rules: readonly DmnRule[]) => agree(decision, rules)
      : (rules: readonly DmnRule[]) => rules.length < 2;
  const found: Overlap[] = [];
  explore(decision, {
    judge: (rules, complete) =>
      settled(rules) ? 'prune' : complete ? 'report' : 'descend',
    report: (picks, rules) =>
      found.push({
        ...witness(decision, picks),
        rules: rules.map((r) => r.id),
      }),
  });
  return found;
}

function explore(
  decision: DmnDecision,
  handlers: Pick<Explore, 'judge' | 'report'>
): void {
  const classes = decision.inputs.map((_, i) => inputClasses(decision, i));
  const walk: Explore = { decision, classes, ...handlers };
  walkTree(
    [judgedVisit(walk, [], decision.rules)],
    (node) => visitsBelow(walk, node),
    (node) => {
      if (node.verdict === 'report') walk.report(node.picks, node.rules);
    }
  );
}

type Visit = {
  readonly picks: readonly InputClass[];
  readonly rules: readonly DmnRule[];
  readonly verdict: Verdict;
};

function judgedVisit(
  walk: Explore,
  picks: readonly InputClass[],
  rules: readonly DmnRule[]
): Visit {
  const complete = picks.length === walk.classes.length;
  return { picks, rules, verdict: walk.judge(rules, complete) };
}

function visitsBelow(walk: Explore, node: Visit): Visit[] {
  if (node.verdict !== 'descend') return [];
  const depth = node.picks.length;
  return (walk.classes[depth] ?? []).map((option) =>
    judgedVisit(
      walk,
      [...node.picks, option],
      node.rules.filter((rule) => {
        const test = rule.inputEntries[depth];
        return test !== undefined && matches(test, option.value);
      })
    )
  );
}

function witness(
  decision: DmnDecision,
  picks: readonly InputClass[]
): { input: DecisionInput; region: Region } {
  const input: Record<string, FeelValue> = {};
  const region: Record<string, string> = {};
  decision.inputs.forEach((column, i) => {
    const pick = picks[i];
    const fallback = inputClasses(decision, i)[0];
    input[column.name] = (pick ?? fallback)?.value ?? null;
    region[column.name] = pick?.label ?? '-';
  });
  return { input, region };
}

function agree(decision: DmnDecision, rules: readonly DmnRule[]): boolean {
  const answers = new Set(
    rules.map((rule) => JSON.stringify(ruleOutput(decision, rule)))
  );
  return answers.size <= 1;
}
