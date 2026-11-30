#!/usr/bin/env bun
// @io-wall-ok — CI entry: reads the environment's secrets, records one drill result.
/**
 * Record one restore drill (Infra, job `infra-restore-drill`) as a sample of
 * `synthetic.check.result` with check `runtime.restoring-a-copy`: 1 when the
 * copy came back and held what production held, 0 otherwise. Sent with the
 * Health run's exporter and credentials (`health-check-results.ts`), so the
 * objective `the-latest-copy-can-be-brought-back`
 * (specs/runtime/data-copies.openslo.yaml) reads it beside Health's checks.
 *
 *   bun run apps/product-ts/scripts/restore-drill-result.ts --env prd --passed true|false
 *
 * Exits 1 when the result could not be recorded.
 */

import {
  RESTORE_DRILL_CHECK,
  SYNTHETIC_CHECK_DIMENSION,
  SYNTHETIC_CHECK_METRIC,
  SYNTHETIC_SERVICE_NAME,
} from '@libs/observability-server-ts/synthetic-checks';
import { exportSecretsMapLive } from '@libs/secrets-server-ts/secrets-io';
import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
import { createDeadlineFetch } from '@pkgs/http-client-shared-ts/deadline-fetch';
import { createGlobalHttpClient } from '@pkgs/http-client-shared-ts/global';
import { otlpGaugeRequest } from '@pkgs/observability-root-shared-ts/otlp-gauge';
import { sendMetrics } from './health-check-results';

/** The OTLP/JSON request that records one drill's verdict at `atMs`. */
export function restoreDrillRequest(input: {
  readonly passed: boolean;
  readonly environment: string;
  readonly atMs: number;
  /** The commit the drill ran from. */
  readonly version: string;
}): unknown {
  return otlpGaugeRequest({
    contract: SYNTHETIC_CHECK_METRIC,
    service: { name: SYNTHETIC_SERVICE_NAME, version: input.version },
    environment: input.environment,
    atMs: input.atMs,
    readings: [
      {
        attributes: { [SYNTHETIC_CHECK_DIMENSION]: RESTORE_DRILL_CHECK },
        value: input.passed ? 1 : 0,
      },
    ],
  });
}

function option(argv: readonly string[], name: string): string {
  const at = argv.indexOf(`--${name}`);
  const value = at === -1 ? undefined : argv[at + 1];
  if (value === undefined || value.startsWith('--')) {
    throw new Error(`restore-drill-result: --${name} is required`);
  }
  return value;
}

if (import.meta.main) {
  const argv = process.argv.slice(2);
  const environment = option(argv, 'env');
  const passed = option(argv, 'passed') === 'true';
  const outcome = await sendMetrics({
    body: JSON.stringify(
      restoreDrillRequest({
        passed,
        environment,
        atMs: wallClock.now(),
        version: process.env['GITHUB_SHA']?.trim() || 'local',
      })
    ),
    secrets: await exportSecretsMapLive(environment),
    fetch: createDeadlineFetch({
      fetch: createGlobalHttpClient().fetch,
      timers: wallTimers,
      timeoutMs: 15_000,
    }),
  });
  if (!outcome.recorded) {
    console.error(
      `restore-drill-result: not recorded in ${environment}: ${outcome.reason}`
    );
    process.exit(1);
  }
  console.log(
    `restore-drill-result: ${passed ? 'passed' : 'failed'} recorded in ${environment}`
  );
}
