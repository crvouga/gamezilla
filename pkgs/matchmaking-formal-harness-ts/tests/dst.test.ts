import { describe, expect, test } from 'bun:test';
import { ENGINES } from '@pkgs/matchmaking-formal-harness-ts/lobby';
import {
  runSchedule,
  scheduleArb,
} from '@pkgs/matchmaking-formal-harness-ts/lobby-world';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

const RUNS: Readonly<Record<string, number>> = {
  sqlite: 200,
  'postgres-live': 60,
};

describe('replicas under deterministic simulation hold the model properties', () => {
  for (const backend of ENGINES) {
    test(`${backend}: concurrent joins, leaves, ticks and availability changes`, async () => {
      await assertProperty(
        'replicas hold the model properties',
        fc.asyncProperty(scheduleArb, async (schedule) => {
          expect(await runSchedule(backend, schedule)).toEqual([]);
        }),
        { seed: 20261210, numRuns: RUNS[backend] ?? 10, endOnFailure: true }
      );
    }, 240_000);
  }
});
