import type { CompareOp, FeelValue, UnaryTest } from './feel';
import { leafTests, numericEndpoints, renderFeelValue } from './feel';
import type { DmnDecision } from './model';

export type InputClass = {
  readonly value: FeelValue;
  readonly label: string;
};

export function thresholds(decision: DmnDecision, index: number): number[] {
  const found = new Set<number>();
  for (const rule of decision.rules) {
    const test = rule.inputEntries[index];
    if (test === undefined) continue;
    for (const value of numericEndpoints(test)) found.add(value);
  }
  return [...found].sort((a, b) => a - b);
}

export function inputClasses(
  decision: DmnDecision,
  index: number
): InputClass[] {
  const domain = decision.inputs[index]?.domain;
  if (domain === undefined) return [];
  if (domain.kind === 'values') {
    return domain.values.map((value) => ({
      value,
      label: renderFeelValue(value),
    }));
  }
  const starts = new Set<number>([domain.min]);
  for (const rule of decision.rules) {
    const test = rule.inputEntries[index];
    if (test === undefined) continue;
    for (const cut of cutPoints(test)) {
      if (cut > domain.min && cut <= domain.max) starts.add(cut);
    }
  }
  const sorted = [...starts].sort((a, b) => a - b);
  return sorted.map((start, i) => {
    const end = (sorted[i + 1] ?? domain.max + 1) - 1;
    return {
      value: start,
      label: start === end ? String(start) : `${String(start)}..${String(end)}`,
    };
  });
}

function cutPoints(test: UnaryTest): number[] {
  return leafTests(test).flatMap(leafCutPoints);
}

function leafCutPoints(test: UnaryTest): number[] {
  switch (test.kind) {
    case 'equal':
      return equalCutPoints(test.value);
    case 'compare':
      return [compareCutPoint(test.op, test.value)];
    case 'interval':
      return [
        test.lowClosed ? Math.ceil(test.low) : Math.floor(test.low) + 1,
        test.highClosed ? Math.floor(test.high) + 1 : Math.ceil(test.high),
      ];
    default:
      return [];
  }
}

function equalCutPoints(value: FeelValue): number[] {
  return typeof value === 'number' && Number.isInteger(value)
    ? [value, value + 1]
    : [];
}

function compareCutPoint(op: CompareOp, value: number): number {
  return op === '<' || op === '>=' ? Math.ceil(value) : Math.floor(value) + 1;
}
