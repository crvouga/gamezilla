// @io-wall-ok — live health: the deployed Worker's trail in Workers Logs.
/** `specs/runtime/request-records.feature` and the after-work scenario of `serving-people.feature`. */

import { expect } from 'bun:test';
import { ENV_FILES } from '@libs/infra-shared-ts/envs';
import {
  appTraceIsReadable,
  requestAppTrace,
} from '@libs/observability-server-ts/app-trace-probe';
import {
  type ReportSource,
  reportsHeard,
} from '@libs/observability-server-ts/report-probes';
import {
  backgroundWork,
  newestTrailAgeMs,
  signedInRequests,
  trailSample,
  unownedTrailRecords,
} from '@libs/observability-server-ts/trail-probes';
import { ObservabilitySecretName as Name } from '@libs/observability-shared-ts/secret-names';
import { wallClock } from '@pkgs/clock-shared-ts/wall';
import { createPrometheusClient } from '@pkgs/observability-root-shared-ts/prometheus';
import { eventually, Then } from './define';
import { type LiveWorld, requireSecret } from './live-world';
import { trailAccess } from './trail-access';
import { wallWait } from './wall-wait';

/** Workers Logs makes a record searchable within a minute or so. */
const INDEX_WAIT_MS = 3 * 60 * 1000;
const RETRY_MS = 10_000;
/** The scheduled drain runs every minute; five missed ones is a stopped trail. */
const TRAIL_STALE_MS = 5 * 60 * 1000;
/** Short, so records written before the last deploy do not decide it. */
const RECENT_MS = 5 * 60 * 1000;

async function freshTrail(w: LiveWorld, name?: string) {
  let ageMs: number | null = null;
  const fresh = await eventually(
    async () => {
      ageMs = await newestTrailAgeMs(trailAccess(w), {
        environment: w.env.env,
        ...(name === undefined ? {} : { name }),
        nowMs: wallClock.now(),
        lookbackMs: TRAIL_STALE_MS,
      });
      return ageMs !== null;
    },
    { maxWaitMs: INDEX_WAIT_MS, retryMs: RETRY_MS, ...wallWait }
  );
  if (fresh) return;
  const sample = await trailSample(trailAccess(w), {
    nowMs: wallClock.now(),
    lookbackMs: TRAIL_STALE_MS,
  });
  throw new Error(
    `nothing${name === undefined ? '' : ` named ${name}`} was written to the trail for ${w.env.env} in the last ${String(TRAIL_STALE_MS / 60_000)} minutes (${sample})`
  );
}

/** The Worker writes one record for each request it answers and each scheduled run. */
Then('the app leaves a trail of what it does for people', async (w) => {
  await freshTrail(w);
});

/** A request sent with a known investigation id is found by it. */
Then(
  'the team can follow the trail of what the app did for someone',
  async (w) => {
    const probe = {
      traceId: crypto.randomUUID().replaceAll('-', ''),
      spanId: crypto.randomUUID().replaceAll('-', '').slice(0, 16),
    };
    expect(
      await requestAppTrace(w.http, w.origins.api, probe),
      'the app could not answer the trace probe'
    ).toBe(true);
    const readable = await eventually(
      () =>
        appTraceIsReadable({
          probe,
          access: trailAccess(w),
          nowMs: wallClock.now(),
          lookbackMs: INDEX_WAIT_MS + RETRY_MS,
        }),
      { maxWaitMs: INDEX_WAIT_MS, retryMs: RETRY_MS, ...wallWait }
    );
    expect(
      readable,
      'the real app handled the request but its record never became readable'
    ).toBe(true);
  }
);

/** The app writes the trail on its own clock, so silence means it stopped. */
Then('the trail is up to date', async (w) => {
  await freshTrail(w, 'outbox.drain');
});

/** A record under a name no environment owns is missed by every query that names one. */
Then(
  'every record in the trail comes from an environment of the app',
  async (w) => {
    const unowned = await unownedTrailRecords(trailAccess(w), {
      deployed: Object.values(ENV_FILES).map((file) => file.env),
      nowMs: wallClock.now(),
      lookbackMs: RECENT_MS,
    });
    expect(
      unowned,
      `records name an environment no deployment owns: ${JSON.stringify(unowned)}`
    ).toEqual([]);
  }
);

/** Without it the team cannot go from a person to what happened to them. */
Then('a request that needs an account says whose it was', async (w) => {
  const seen = await signedInRequests(trailAccess(w), {
    environment: w.env.env,
    nowMs: wallClock.now(),
    lookbackMs: RECENT_MS,
  });
  if (seen.answered === 0) return;
  expect(
    seen.nameless,
    `${String(seen.nameless)} of ${String(seen.answered)} recent requests that need an account do not say whose they were`
  ).toBe(0);
});

/** A few runs, short enough that a fix just deployed is judged by its own. */
const WORK_WINDOW_MS = 3 * 60 * 1000;
/** Contention happens; a drain failing one run in four is something else. */
const WORK_FAILURE_LIMIT = 0.25;

/** The drain delivers everything the app does after answering a person. */
Then('the app finishes the work it does after answering people', async (w) => {
  let seen = { runs: 0, failed: 0 };
  const succeeded = await eventually(
    async () => {
      seen = await backgroundWork(trailAccess(w), {
        environment: w.env.env,
        nowMs: wallClock.now(),
        lookbackMs: WORK_WINDOW_MS,
      });
      return seen.runs > 0 && seen.failed / seen.runs <= WORK_FAILURE_LIMIT;
    },
    {
      maxWaitMs: INDEX_WAIT_MS + WORK_WINDOW_MS,
      retryMs: RETRY_MS,
      ...wallWait,
    }
  );
  expect(
    succeeded,
    `${String(seen.failed)} of ${String(seen.runs)} scheduled outbox drains in the last ${String(WORK_WINDOW_MS / 60_000)} minutes failed`
  ).toBe(true);
});

function foundationSecret(name: string): string {
  try {
    return requireSecret(name);
  } catch (cause) {
    throw new Error(`${name} missing — run @libs/infra#apply:foundation`, {
      cause,
    });
  }
}

/**
 * The device and background reports the objectives are judged from reached
 * the metrics backend in the last day. The team's own journeys open the app
 * in a real browser and save changes every day, so none at all means the
 * reports are lost, not that nobody came (`report-probes.ts`).
 */
async function heard(
  w: Parameters<Parameters<typeof Then>[1]>[0],
  source: ReportSource
): Promise<number> {
  const client = createPrometheusClient({
    baseUrl: foundationSecret(Name.prometheusUrl),
    user: foundationSecret(Name.prometheusUser),
    token: foundationSecret(Name.tempoToken),
    fetch: (input, init) => w.http.fetch(input, init),
  });
  return reportsHeard({
    client,
    source,
    environment: w.env.env,
    atMs: wallClock.now(),
  });
}

Then(
  "the team has heard within the last day how the app felt on people's devices",
  async (w) => {
    expect(
      await heard(w, 'devices'),
      'no device report reached the metrics backend in the last day'
    ).toBeGreaterThan(0);
  }
);

Then(
  'the team has heard within the last day what the app did for people in the background',
  async (w) => {
    expect(
      await heard(w, 'background'),
      'no background report reached the metrics backend in the last day'
    ).toBeGreaterThan(0);
  }
);
