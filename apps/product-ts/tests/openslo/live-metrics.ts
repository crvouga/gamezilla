// @io-wall-ok clock timers network

import { LOCAL_SECRETS_ENV, secretsEnv } from '@libs/infra-shared-ts/envs';
import { alertingBinding } from '@libs/observability-server-ts/slo-alerts';
import {
  metricMeasures,
  metricSettings,
} from '@libs/observability-server-ts/slo-live';
import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
import { createDeadlineFetch } from '@pkgs/http-client-shared-ts/deadline-fetch';
import { createGlobalHttpClient } from '@pkgs/http-client-shared-ts/global';
import { createPrometheusClient } from '@pkgs/observability-root-shared-ts/prometheus';
import type {
  Measure,
  ObjectivesBinding,
} from '@pkgs/openslo-shared-ts/registry';

const QUERY_DEADLINE_MS = 60_000;
const MAX_RESPONSE_BYTES = 16 * 1_048_576;

function measuredEnvironment(): string {
  return secretsEnv(process.env['SECRETS_ENV']?.trim() || LOCAL_SECRETS_ENV)
    .env;
}

function liveMeasures(
  slis: readonly string[]
): Readonly<Record<string, Measure>> {
  let opened: Readonly<Record<string, Measure>> | undefined;
  const open = (): Readonly<Record<string, Measure>> => {
    opened ??= metricMeasures({
      client: createPrometheusClient({
        ...metricSettings(process.env),
        maxResponseBytes: MAX_RESPONSE_BYTES,
        fetch: createDeadlineFetch({
          fetch: createGlobalHttpClient().fetch,
          timers: wallTimers,
          timeoutMs: QUERY_DEADLINE_MS,
        }),
      }),
      environment: measuredEnvironment(),
      slis,
    });
    return opened;
  };
  return Object.fromEntries(
    slis.map((sli): [string, Measure] => [
      sli,
      async (context) => {
        const measure = open()[sli];
        if (measure === undefined) throw new Error(`no measure for ${sli}`);
        return measure(context);
      },
    ])
  );
}

export function liveMetricBinding(input: {
  readonly spec: string;
  readonly slis: readonly string[];
}): ObjectivesBinding {
  return {
    spec: input.spec,
    layer: 'release',
    measure: liveMeasures(input.slis),
    nowMs: () => wallClock.now(),
    alerting: alertingBinding({ environment: measuredEnvironment() }),
    whenNoEvidence: 'quiet',
  };
}
