import type { DecisionInput, Evaluation } from './evaluate';
import { evaluateDecision } from './evaluate';
import type { FeelValue } from './feel';
import type { DmnDecision } from './model';
import { thresholds } from './partition';

export type DecisionCase = {
  readonly id: string;
  readonly input: DecisionInput;
  readonly expected: Evaluation;
};

export function caseValues(decision: DmnDecision, index: number): FeelValue[] {
  const domain = decision.inputs[index]?.domain;
  if (domain === undefined) return [];
  if (domain.kind === 'values') return [...domain.values];
  const picks = new Set<number>([domain.min, domain.max, 0, 1]);
  for (const t of thresholds(decision, index)) {
    const near = Number.isInteger(t)
      ? [t - 1, t, t + 1]
      : [Math.floor(t), Math.ceil(t)];
    for (const value of near) picks.add(value);
  }
  return [...picks]
    .filter((v) => v >= domain.min && v <= domain.max)
    .sort((a, b) => a - b);
}

export function generateCases(decision: DmnDecision): DecisionCase[] {
  let inputs: Record<string, FeelValue>[] = [{}];
  decision.inputs.forEach((column, i) => {
    const values = caseValues(decision, i);
    inputs = inputs.flatMap((partial) =>
      values.map((value) => ({ ...partial, [column.name]: value }))
    );
  });
  return inputs.map((input) => ({
    id: caseId(input),
    input,
    expected: evaluateDecision(decision, input),
  }));
}

export function caseId(input: DecisionInput): string {
  const parts = Object.entries(input).map(
    ([name, value]) => `${name}=${String(value)}`
  );
  return parts.length === 0 ? '-' : parts.join('/');
}
