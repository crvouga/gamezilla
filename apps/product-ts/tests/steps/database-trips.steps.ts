// @io-wall-ok — live health: the deployed app's own record of one request.
/** `specs/runtime/serving-people.feature`. */

import { expect } from 'bun:test';
import {
  readDatabaseOpenMs,
  requestDatabaseTrace,
} from '@libs/observability-server-ts/app-trace-probe';
import { findTrailRecord } from '@libs/observability-server-ts/trail-probes';
import { wallClock } from '@pkgs/clock-shared-ts/wall';
import { eventually, Then } from './define';
import { trailAccess } from './trail-access';
import { wallWait } from './wall-wait';

/**
 * The API runs beside its database (`databasePlacement` in
 * `libs/infra-shared-ts/src/wrangler.ts`), where opening a connection costs
 * a local handshake and a few short round trips: about 15 ms. From across the
 * country the same span measured 112 to 194 ms in Release's traces. 60 ms is
 * four times what a placed Worker needs and about half of the least a distant
 * one took, so it passes ordinary jitter and fails a Worker that is not beside
 * its data. The release journeys model that hop; this is the one place the
 * claim meets the deployed environment.
 */
export const REACH_DATABASE_MS_LIMIT = 60;
/** The quickest of a few, so one cold start does not decide it. */
const PROBES = 3;
const RECORD_WAIT_MS = 3 * 60 * 1000;
const RETRY_MS = 10_000;

function newProbe() {
  return {
    traceId: crypto.randomUUID().replaceAll('-', ''),
    spanId: crypto.randomUUID().replaceAll('-', '').slice(0, 16),
  };
}

Then(
  'the app brings up what people saved without keeping them waiting',
  async (w) => {
    const probes = Array.from({ length: PROBES }, newProbe);
    for (const probe of probes)
      expect(
        await requestDatabaseTrace(w.http, w.origins.api, probe),
        'the app could not answer the request that needs what people saved'
      ).toBe(true);
    const reached = new Map<string, number>();
    const readable = await eventually(
      async () => {
        for (const probe of probes) {
          if (reached.has(probe.traceId)) continue;
          const ms = await readDatabaseOpenMs({
            probe,
            access: trailAccess(w),
            nowMs: wallClock.now(),
            lookbackMs: RECORD_WAIT_MS + RETRY_MS,
          });
          if (ms !== null) reached.set(probe.traceId, ms);
        }
        return reached.size === probes.length;
      },
      { maxWaitMs: RECORD_WAIT_MS, retryMs: RETRY_MS, ...wallWait }
    );
    if (!readable) {
      const found = await Promise.all(
        probes.map((probe) =>
          findTrailRecord(trailAccess(w), {
            traceId: probe.traceId,
            nowMs: wallClock.now(),
            lookbackMs: RECORD_WAIT_MS + RETRY_MS,
          })
        )
      );
      throw new Error(
        `the requests were answered but their trips to what people saved never became readable; their records: ${JSON.stringify(found.map((record) => (record === null ? null : { trail: record['trail'], statusCode: record['statusCode'], spans: record['spans'], steps: record['steps'] })))}`
      );
    }
    const times = [...reached.values()];
    expect(
      Math.min(...times),
      `reaching what people saved takes this long at best (ms); the app is not beside it. All: ${JSON.stringify(times.map(Math.round))}`
    ).toBeLessThanOrEqual(REACH_DATABASE_MS_LIMIT);
  }
);
