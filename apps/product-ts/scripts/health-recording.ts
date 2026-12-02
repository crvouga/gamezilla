// @io-wall-ok filesystem process environment
import { mkdirSync, writeFileSync } from 'node:fs';
import { relative } from 'node:path';
import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
import { readEvidence } from '@pkgs/conformance-server-ts/evidence-store';
import { createDeadlineFetch } from '@pkgs/http-client-shared-ts/deadline-fetch';
import { createGlobalHttpClient } from '@pkgs/http-client-shared-ts/global';
import { createPrometheusClient } from '@pkgs/observability-root-shared-ts/prometheus';
import { readFailures } from '@pkgs/openslo-server-ts/failures';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import type { ConfirmOutcome } from './health-check-results';
import {
  confirmCheckResults,
  featureVerdicts,
  recordCheckResults,
} from './health-check-results';
import {
  ALERT_FAILURES_DIR,
  alertFailuresFile,
  FEATURE_DIRS,
  OBJECTIVE_DIRS,
  REPO_ROOT,
} from './health-paths';
import type { Cli } from './health-scope';

export function keepObjectiveFailures(environment: string): void {
  const failures = readFailures(OBJECTIVE_DIRS.reportDir);
  mkdirSync(ALERT_FAILURES_DIR, { recursive: true });
  writeFileSync(
    alertFailuresFile(environment),
    `${JSON.stringify(failures, null, 2)}\n`
  );
  if (failures.length > 0) {
    process.stdout.write(
      `health objectives: ${String(failures.length)} failed checks in ${environment} kept in ${slashPath(relative(REPO_ROOT, alertFailuresFile(environment)))}\n`
    );
  }
}

export async function recordChecks(input: {
  readonly cli: Cli;
  readonly environment: string;
  readonly features: readonly string[];
  readonly secrets: ReadonlyMap<string, string>;
}): Promise<boolean> {
  if (input.cli.objectives || input.cli.tags !== undefined) return true;
  const version = process.env['GITHUB_SHA']?.trim() || 'local';
  const outcome = await recordCheckResults({
    verdicts: featureVerdicts({
      featureUris: input.features,
      records: readEvidence(FEATURE_DIRS.reportDir).records,
    }),
    environment: input.environment,
    version,
    secrets: input.secrets,
    fetch: createDeadlineFetch({
      fetch: createGlobalHttpClient().fetch,
      timers: wallTimers,
      timeoutMs: 15_000,
    }),
    nowMs: wallClock.now(),
  });
  if (!outcome.recorded) {
    console.error(`health: check results not recorded: ${outcome.reason}`);
    return false;
  }
  process.stdout.write(
    `health: recorded ${String(outcome.checks)} check results for the objectives\n`
  );
  if (input.cli.release) return true;
  const confirmed = await confirmRecorded({
    names: outcome.names,
    environment: input.environment,
    version,
    secrets: input.secrets,
  });
  if (!confirmed.confirmed) {
    console.error(`health: check results not stored: ${confirmed.reason}`);
    return false;
  }
  process.stdout.write('health: every recorded check result is queryable\n');
  return true;
}

async function confirmRecorded(input: {
  readonly names: readonly string[];
  readonly environment: string;
  readonly version: string;
  readonly secrets: ReadonlyMap<string, string>;
}): Promise<ConfirmOutcome> {
  const read = (key: string) => input.secrets.get(key)?.trim() ?? '';
  const [url, user, token] = [
    read('OBS_PROMETHEUS_URL'),
    read('OBS_PROMETHEUS_USER'),
    read('OBS_TEMPO_TOKEN'),
  ];
  if (url === '' || user === '' || token === '')
    return {
      confirmed: false,
      reason:
        "OBS_PROMETHEUS_URL, OBS_PROMETHEUS_USER and OBS_TEMPO_TOKEN must be set in the environment's secrets to read the results back",
    };
  return confirmCheckResults({
    checks: input.names,
    environment: input.environment,
    version: input.version,
    prometheus: createPrometheusClient({
      baseUrl: url,
      user,
      token,
      fetch: createDeadlineFetch({
        fetch: createGlobalHttpClient().fetch,
        timers: wallTimers,
        timeoutMs: 15_000,
      }),
    }),
    now: () => wallClock.now(),
    wait: (ms) =>
      new Promise<void>((resolve) => {
        wallTimers.setTimeout(resolve, ms);
      }),
  });
}
