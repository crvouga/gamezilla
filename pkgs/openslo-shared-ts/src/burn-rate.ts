import { parseDuration } from './window';

export type Counts = { readonly good: number; readonly total: number };

export function errorBudget(target: number): number {
  return 1 - target;
}

export function burnRate(counts: Counts, target: number): number | null {
  if (counts.total <= 0) return null;
  const bad = Math.max(0, counts.total - counts.good) / counts.total;
  const budget = errorBudget(target);
  if (budget <= 0) return bad > 0 ? Number.POSITIVE_INFINITY : 0;
  return bad / budget;
}

export function budgetRemaining(counts: Counts, target: number): number | null {
  const burn = burnRate(counts, target);
  return burn === null ? null : 1 - burn;
}

export function maxBurnRate(target: number): number {
  const budget = errorBudget(target);
  return budget <= 0 ? Number.POSITIVE_INFINITY : 1 / budget;
}

export function budgetSpent(input: {
  readonly factor: number;
  readonly lookback: string;
  readonly window: string;
}): number {
  const lookbackMs = parseDuration(input.lookback);
  const windowMs = parseDuration(input.window);
  if (lookbackMs === null || windowMs === null) {
    throw new Error(
      `openslo: bad duration in budgetSpent (${input.lookback}, ${input.window})`
    );
  }
  return (input.factor * lookbackMs) / windowMs;
}
