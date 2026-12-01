export const SMOKE_ATTEMPTS = 6;
export const SMOKE_INTERVAL_MS = 8000;
export const SMOKE_PROBE_TIMEOUT_MS = 5000;

export type SmokePolicy = {
  readonly attempts: number;
  readonly intervalMs: number;
  readonly probeTimeoutMs: number;
};

export const DEFAULT_SMOKE_POLICY: SmokePolicy = {
  attempts: SMOKE_ATTEMPTS,
  intervalMs: SMOKE_INTERVAL_MS,
  probeTimeoutMs: SMOKE_PROBE_TIMEOUT_MS,
};

export const PROMOTION_SMOKE_POLICY: SmokePolicy = {
  attempts: 5,
  intervalMs: 4000,
  probeTimeoutMs: 5000,
};

export const RECOVERY_SMOKE_POLICY: SmokePolicy = {
  attempts: 2,
  intervalMs: 2000,
  probeTimeoutMs: 4000,
};

export const ROLLBACK_READ_TIMEOUT_MS = 5000;
export const ROLLBACK_SWITCH_TIMEOUT_MS = 10_000;
export const ROLLBACK_BUDGET_SECONDS = 30;

export type HealthPorts = {
  readonly probe: (url: string, timeoutMs: number) => Promise<boolean>;
  readonly sleep: (ms: number) => Promise<void>;
};

export function smokeWorstCaseSeconds(policy: SmokePolicy): number {
  const probing = policy.attempts * policy.probeTimeoutMs;
  const waiting = (policy.attempts - 1) * policy.intervalMs;
  return (probing + waiting) / 1000;
}

export function rollbackWorstCaseSeconds(options: {
  readonly reads: number;
}): number {
  const calls =
    options.reads * ROLLBACK_READ_TIMEOUT_MS + ROLLBACK_SWITCH_TIMEOUT_MS;
  return calls / 1000 + smokeWorstCaseSeconds(RECOVERY_SMOKE_POLICY);
}

async function healthy(
  ports: HealthPorts,
  url: string,
  policy: SmokePolicy
): Promise<boolean> {
  for (let attempt = 1; attempt <= policy.attempts; attempt += 1) {
    if (await ports.probe(url, policy.probeTimeoutMs)) return true;
    if (attempt < policy.attempts) await ports.sleep(policy.intervalMs);
  }
  return false;
}

export async function smokeCheck(
  ports: HealthPorts,
  urls: readonly string[],
  policy: SmokePolicy = DEFAULT_SMOKE_POLICY
): Promise<readonly string[]> {
  const results = await Promise.all(
    urls.map((url) => healthy(ports, url, policy))
  );
  return urls.filter((_, index) => !results[index]);
}
