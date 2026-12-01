import { type CiBudgets, SECONDS_PER_DAY } from './ci-budgets';

export type Promotion = {
  readonly arrivedAt: number;
  readonly startedAt: number | null;
  readonly finishedAt: number | null;
};

export function serializedSectionSeconds(budgets: CiBudgets): number {
  const perGroup = new Map<string, number>();
  for (const job of Object.values(budgets.throughput.serializedJobs)) {
    if (job.exceptional === true) continue;
    perGroup.set(
      job.concurrencyGroup,
      Math.max(perGroup.get(job.concurrencyGroup) ?? 0, job.budgetSeconds)
    );
  }
  return Math.max(0, ...perGroup.values());
}

export function sustainedUtilization(budgets: CiBudgets): number {
  return (
    (budgets.throughput.requiredDeploymentsPerDay *
      serializedSectionSeconds(budgets)) /
    SECONDS_PER_DAY
  );
}

export function dailyCapacity(budgets: CiBudgets): number {
  return SECONDS_PER_DAY / serializedSectionSeconds(budgets);
}

export function queuedPromotions(
  arrivals: readonly number[],
  serviceSeconds: number
): readonly Promotion[] {
  let free = 0;
  return [...arrivals]
    .sort((a, b) => a - b)
    .map((arrivedAt) => {
      const startedAt = Math.max(arrivedAt, free);
      free = startedAt + serviceSeconds;
      return { arrivedAt, startedAt, finishedAt: free };
    });
}

type Slot = { running: number | null; pending: number | null };

export function coalescedPromotions(
  arrivals: readonly number[],
  serviceSeconds: number
): readonly Promotion[] {
  const order = [...arrivals].sort((a, b) => a - b);
  const results = new Map<number, Promotion>();
  const slot: Slot = { running: null, pending: null };
  let busyUntil = 0;
  const start = (index: number, at: number): void => {
    slot.running = index;
    busyUntil = at + serviceSeconds;
    results.set(index, {
      arrivedAt: order[index] ?? 0,
      startedAt: at,
      finishedAt: busyUntil,
    });
  };
  order.forEach((arrivedAt, index) => {
    if (slot.pending !== null && busyUntil <= arrivedAt) {
      start(slot.pending, busyUntil);
      slot.pending = null;
    }
    if (slot.running === null || busyUntil <= arrivedAt) {
      start(index, arrivedAt);
      return;
    }
    if (slot.pending !== null) {
      results.set(slot.pending, {
        arrivedAt: order[slot.pending] ?? 0,
        startedAt: null,
        finishedAt: null,
      });
    }
    slot.pending = index;
  });
  if (slot.pending !== null) start(slot.pending, busyUntil);
  return order.map(
    (arrivedAt, index) =>
      results.get(index) ?? { arrivedAt, startedAt: null, finishedAt: null }
  );
}

export function waitSeconds(promotion: Promotion): number {
  return promotion.startedAt === null
    ? 0
    : promotion.startedAt - promotion.arrivedAt;
}

export function nearestRank(
  values: readonly number[],
  percentile: number
): number {
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil((sorted.length * percentile) / 100));
  return sorted[rank - 1] ?? 0;
}

export function evenlySpacedArrivals(
  count: number,
  spanSeconds: number
): readonly number[] {
  return Array.from({ length: count }, (_, index) =>
    Math.floor((index * spanSeconds) / count)
  );
}

export function capacityViolations(budgets: CiBudgets): string[] {
  const t = budgets.throughput;
  const section = serializedSectionSeconds(budgets);
  const problems: string[] = [];
  if (section <= 0) return ['no serialized promotion section is declared'];
  const utilization = sustainedUtilization(budgets);
  if (utilization > t.maxUtilization)
    problems.push(
      `${String(t.requiredDeploymentsPerDay)} deployments a day through a ${String(section)}s serialized section is ${(utilization * 100).toFixed(0)}% utilized; the limit is ${(t.maxUtilization * 100).toFixed(0)}%. Shorten the serialized section; do not raise the limit.`
    );
  if (section > t.maxQueueWaitSeconds)
    problems.push(
      `a ${String(section)}s serialized section can make the next promotion wait longer than ${String(t.maxQueueWaitSeconds)}s`
    );
  const sustained = queuedPromotions(
    evenlySpacedArrivals(t.requiredDeploymentsPerDay, SECONDS_PER_DAY),
    section
  );
  const worst = nearestRank(sustained.map(waitSeconds), 100);
  if (worst > t.maxQueueWaitSeconds)
    problems.push(
      `sustained load waits ${String(worst)}s for promotion; the limit is ${String(t.maxQueueWaitSeconds)}s`
    );
  const burst = coalescedPromotions(
    evenlySpacedArrivals(t.burstDeploymentsPerHour, 60),
    section
  );
  const newest = burst.at(-1);
  if (newest?.finishedAt === null || newest === undefined)
    problems.push('the newest commit of a burst is never promoted');
  return problems;
}
