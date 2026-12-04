import { cliClock, cliTimers } from '@libs/secrets-shared-ts/cli-io';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import { fmtElapsed } from './fmt';
import type { HealthResult } from './http-probe';
import { httpProbe } from './http-probe';

const log = createLogger({ name: 'secrets:wait-for-http', now: cliClock.now });

const DEFAULT_MAX_WAIT_MS = 5 * 60 * 1000;
const DEFAULT_RETRY_MS = 5_000;
const DEFAULT_PROBE_TIMEOUT_MS = 15_000;

type WaitOptions = {
  label?: string;
  maxWaitMs?: number;
  retryMs?: number;
  probeTimeoutMs?: number;
  accept?: (result: HealthResult) => boolean;
};

type WaitPlan = {
  readonly label: string;
  readonly accept: (result: HealthResult) => boolean;
  readonly maxWaitMs: number;
  readonly retryMs: number;
  readonly probeTimeoutMs: number;
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => cliTimers.setTimeout(resolve, ms));
}

function isProbeHealthy(result: HealthResult): boolean {
  const status = result.status;
  return result.ok && status !== undefined && status > 0;
}

function describeProbe(result: HealthResult): string {
  if (result.error !== undefined) return result.error;
  return result.status === undefined
    ? 'no HTTP status'
    : `HTTP ${String(result.status)}`;
}

function planWait(rawUrl: string, opts: WaitOptions): WaitPlan {
  return {
    label: opts.label ?? rawUrl,
    accept: opts.accept ?? isProbeHealthy,
    maxWaitMs: opts.maxWaitMs ?? DEFAULT_MAX_WAIT_MS,
    retryMs: opts.retryMs ?? DEFAULT_RETRY_MS,
    probeTimeoutMs: opts.probeTimeoutMs ?? DEFAULT_PROBE_TIMEOUT_MS,
  };
}

function attemptBudget(plan: WaitPlan): number {
  return plan.retryMs > 0
    ? Math.ceil(plan.maxWaitMs / plan.retryMs) + 2
    : Number.MAX_SAFE_INTEGER;
}

async function probeAttempt(
  rawUrl: string,
  plan: WaitPlan,
  started: number,
  attempt: number
): Promise<HealthResult | undefined> {
  const elapsed = cliClock.now() - started;
  const elapsedStr = fmtElapsed(elapsed);
  const result = await httpProbe(rawUrl, plan.probeTimeoutMs);

  if (plan.accept(result)) {
    log.info(
      `${plan.label} ${rawUrl} — HTTP ${result.status} OK (${elapsedStr}).`
    );
    return result;
  }

  const detail = describeProbe(result);
  if (elapsed >= plan.maxWaitMs) {
    assert.fail(
      `${plan.label} not healthy at ${rawUrl} after ${elapsedStr}: ${detail}`
    );
  }

  const maxAttempts = Math.ceil(plan.maxWaitMs / plan.retryMs);
  log.info(
    `Waiting for ${plan.label} ${rawUrl} — attempt ${attempt}/${maxAttempts}, ${detail}, ${elapsedStr} elapsed (max ${fmtElapsed(plan.maxWaitMs)})`
  );
  await sleep(plan.retryMs);
  return undefined;
}

export async function waitForHttp(
  rawUrl: string,
  opts: WaitOptions = {}
): Promise<HealthResult> {
  const plan = planWait(rawUrl, opts);
  const started = cliClock.now();
  const budget = attemptBudget(plan);
  for (let index = 0; index < budget; index++) {
    const healthy = await probeAttempt(rawUrl, plan, started, index + 1);
    if (healthy !== undefined) return healthy;
  }
  assert.fail(
    `${plan.label} not healthy at ${rawUrl} after ${fmtElapsed(cliClock.now() - started)}: attempt budget exhausted`
  );
}
