import { describe, expect, test } from 'bun:test';
import {
  ENGINES,
  joinInput,
  openLobby,
} from '@pkgs/matchmaking-formal-harness-ts/lobby';
import {
  matchedRows,
  truthy,
  waitingRows,
} from '@pkgs/matchmaking-formal-harness-ts/lobby-rows';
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

test('a leave committed after candidate selection prevents the whole match', async () => {
  let interrupt: (() => Promise<void>) | undefined;
  const lobby = await openLobby('postgres-live', {
    replicas: 2,
    restrictionsFor: async () => {
      const leave = interrupt;
      interrupt = undefined;
      await leave?.();
      return [];
    },
  });
  try {
    const [first, second] = lobby.replicas;
    if (!first || !second) throw new Error('missing replicas');
    const { participantId } = await first.join(joinInput('alice', 'a'));
    if (participantId === null) throw new Error('missing search');
    await first.join(joinInput('bob', 'b'));
    interrupt = async () => {
      const left = await second.leave({
        ownerId: 'alice',
        participantId,
        requestId: 'leave',
      });
      expect(left.removed).toBe(true);
    };
    expect((await first.tick()).matches).toBe(0);
    expect(interrupt).toBeUndefined();
    expect(await matchedRows(lobby.store)).toEqual([]);
    const waiting = await waitingRows(lobby.store);
    expect(
      waiting.filter((row) => truthy(row.live)).map((row) => row.owner_id)
    ).toEqual(['bob']);
  } finally {
    await lobby.close();
  }
});
