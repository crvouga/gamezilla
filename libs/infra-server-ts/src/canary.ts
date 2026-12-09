import type { HealthPorts } from './release-health.ts';
import { fieldOf, isJsonRecord } from './wire-shape.ts';

export type CanaryPolicy = {
  readonly canaryPercentage: number;
  readonly baselineSamples: number;
  readonly canarySamples: number;
  readonly sampleIntervalMs: number;
  readonly probeTimeoutMs: number;
  readonly maxErrorRate: number;
  readonly maxLatencyMultiplier: number;
  readonly minLatencyHeadroomMs: number;
  readonly absoluteLatencyCeilingMs: number;
  readonly toleratedSlowProbes: number;
};

export type ProbeWindow = {
  readonly total: number;
  readonly failures: number;
  readonly errorRate: number;
  readonly latenciesMs: readonly number[];
  readonly p95Ms: number;
};

export type CanaryVerdict =
  | { readonly ok: true; readonly summary: string }
  | { readonly ok: false; readonly reason: string };

export type CanaryPorts = HealthPorts & {
  readonly now?: () => number;
};

export const DEFAULT_CANARY_POLICY: CanaryPolicy = {
  canaryPercentage: 10,
  baselineSamples: 2,
  canarySamples: 4,
  sampleIntervalMs: 500,
  probeTimeoutMs: 5000,
  maxErrorRate: 0,
  maxLatencyMultiplier: 3,
  minLatencyHeadroomMs: 1000,
  absoluteLatencyCeilingMs: 4000,
  toleratedSlowProbes: 1,
};

function isPassingCheckGroup(group: unknown): boolean {
  return (
    Array.isArray(group) &&
    group.length > 0 &&
    group.every((entry) => fieldOf(entry, 'status') === 'pass')
  );
}

export function isReadinessBody(body: unknown): boolean {
  if (fieldOf(body, 'status') !== 'pass') return false;
  const checks = fieldOf(body, 'checks');
  if (!isJsonRecord(checks)) return false;
  const groups = Object.values(checks);
  return groups.length > 0 && groups.every(isPassingCheckGroup);
}

export function canaryMessage(commit: string, percentage: number): string {
  return `canary ${String(percentage)}%: ${commit}`;
}

export function canaryRollbackMessage(commit: string, reason: string): string {
  return `rollback: ${commit} failed canary (${reason})`;
}

function percentile95(sorted: readonly number[]): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(
    sorted.length - 1,
    Math.ceil(sorted.length * 0.95) - 1
  );
  return sorted[index] ?? 0;
}

export async function measureWindow(
  ports: CanaryPorts,
  urls: readonly string[],
  options: {
    readonly samples: number;
    readonly intervalMs: number;
    readonly probeTimeoutMs: number;
  }
): Promise<ProbeWindow> {
  const now = ports.now ?? (() => 0);
  const latenciesMs: number[] = [];
  let total = 0;
  let failures = 0;
  for (let sample = 0; sample < options.samples; sample += 1) {
    if (sample > 0 && options.intervalMs > 0) {
      await ports.sleep(options.intervalMs);
    }
    const round = await Promise.all(
      urls.map(async (url) => {
        const started = now();
        const ok = await ports.probe(url, options.probeTimeoutMs);
        return { ok, elapsed: Math.max(0, now() - started) };
      })
    );
    for (const result of round) {
      total += 1;
      if (!result.ok) failures += 1;
      latenciesMs.push(result.elapsed);
    }
  }
  const sorted = [...latenciesMs].sort((a, b) => a - b);
  return {
    total,
    failures,
    errorRate: total === 0 ? 0 : failures / total,
    latenciesMs: sorted,
    p95Ms: percentile95(sorted),
  };
}

export function compareCanaryToBaseline(
  baseline: ProbeWindow,
  canary: ProbeWindow,
  policy: CanaryPolicy = DEFAULT_CANARY_POLICY
): CanaryVerdict {
  if (
    canary.errorRate > policy.maxErrorRate ||
    canary.errorRate > baseline.errorRate
  ) {
    return {
      ok: false,
      reason: `error rate ${(canary.errorRate * 100).toFixed(1)}% exceeded baseline ${(baseline.errorRate * 100).toFixed(1)}%`,
    };
  }
  const relativeLimitMs = Math.max(
    baseline.p95Ms * policy.maxLatencyMultiplier,
    baseline.p95Ms + policy.minLatencyHeadroomMs
  );
  const budgetMs = Math.min(policy.absoluteLatencyCeilingMs, relativeLimitMs);
  const slowProbes = canary.latenciesMs.filter(
    (latency) => latency > budgetMs
  ).length;
  if (canary.p95Ms > budgetMs && slowProbes > policy.toleratedSlowProbes) {
    return {
      ok: false,
      reason: `p95 latency ${String(canary.p95Ms)}ms exceeded budget ${String(budgetMs)}ms (baseline ${String(baseline.p95Ms)}ms; ${String(slowProbes)} of ${String(canary.total)} probes over budget)`,
    };
  }
  return {
    ok: true,
    summary: `canary ok (${String(canary.failures)}/${String(canary.total)} failed, p95 ${String(canary.p95Ms)}ms vs baseline ${String(baseline.p95Ms)}ms)`,
  };
}
