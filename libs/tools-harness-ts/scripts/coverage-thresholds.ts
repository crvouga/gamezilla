import type { PackageCoverage } from './report';

type Metric = 'lines' | 'functions' | 'branches';

export type CoverageThreshold = {
  readonly metric: Metric;
  readonly minimum: number;
};

export const THRESHOLD_ENV: ReadonlyMap<Metric, string> = new Map<
  Metric,
  string
>([
  ['lines', 'VERIFY_MIN_LINE_COVERAGE'],
  ['functions', 'VERIFY_MIN_FUNCTION_COVERAGE'],
  ['branches', 'VERIFY_MIN_BRANCH_COVERAGE'],
]);

function parseMinimum(raw: string, source: string): number {
  const value = Number(raw);
  if (
    raw.trim() === '' ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 100
  ) {
    throw new Error(
      `[coverage] ${source} must be a percentage from 0 to 100, got ${JSON.stringify(raw)}`
    );
  }
  return value;
}

export function coverageThresholds(
  flags: ReadonlyMap<string, string>,
  env: Readonly<Record<string, string | undefined>>
): CoverageThreshold[] {
  const thresholds: CoverageThreshold[] = [];
  for (const [metric, key] of THRESHOLD_ENV) {
    const flag = `--min-${metric}`;
    const cli = flags.get(flag);
    const raw = cli ?? env[key];
    if (raw === undefined) continue;
    thresholds.push({
      metric,
      minimum: parseMinimum(raw, cli === undefined ? key : flag),
    });
  }
  return thresholds;
}

export function coverageFailures(
  totals: PackageCoverage,
  thresholds: readonly CoverageThreshold[]
): string[] {
  const failures: string[] = [];
  for (const { metric, minimum } of thresholds) {
    const found = totals[`${metric}Found`];
    const actual = found === 0 ? 0 : (totals[`${metric}Hit`] * 100) / found;
    if (actual >= minimum) continue;
    const measured = found === 0 ? ' (no coverage data)' : '';
    const name = metric === 'branches' ? 'branch' : metric.slice(0, -1);
    failures.push(
      `[coverage] ${name} coverage is ${String(actual)}%${measured}, below required ${String(minimum)}%`
    );
  }
  return failures;
}
