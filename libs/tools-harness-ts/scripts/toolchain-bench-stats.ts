export type BenchSample = {
  readonly wallMs: number;
  readonly cpuMs: number;
  readonly peakRssMb: number;
  readonly processes: number;
  readonly exitCode: number;
};

export type BenchSummary = {
  readonly runs: number;
  readonly wallMs: number;
  readonly cpuMs: number;
  readonly peakRssMb: number;
  readonly processes: number;
};

export type BenchBudget = {
  readonly wallMs: number;
  readonly cpuMs: number;
  readonly peakRssMb: number;
};

export function median(values: readonly number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length === 0) return 0;
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? 0)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

export function summarize(samples: readonly BenchSample[]): BenchSummary {
  return {
    runs: samples.length,
    wallMs: Math.round(median(samples.map((sample) => sample.wallMs))),
    cpuMs: Math.round(median(samples.map((sample) => sample.cpuMs))),
    peakRssMb: Math.round(median(samples.map((sample) => sample.peakRssMb))),
    processes: Math.max(0, ...samples.map((sample) => sample.processes)),
  };
}

export function budgetBreaches(
  id: string,
  summary: BenchSummary,
  budget: BenchBudget | undefined
): readonly string[] {
  if (budget === undefined)
    return [`${id} has no budget in toolchain-budgets.json`];
  return (['wallMs', 'cpuMs', 'peakRssMb'] as const).flatMap((metric) =>
    summary[metric] > budget[metric]
      ? [
          `${id} ${metric} ${summary[metric]} exceeds its budget ${budget[metric]}`,
        ]
      : []
  );
}

export function throughputPerMinute(instances: number, wallMs: number): number {
  return wallMs <= 0 ? 0 : Math.round((instances * 60_000) / wallMs);
}
