import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import {
  leave,
  updateFormulas,
} from '@pkgs/matchmaking-root-harness-ts/actions';
import { ratingWithin } from '@pkgs/matchmaking-root-harness-ts/attrs';
import { registerTestCrashHandler } from '@pkgs/matchmaking-root-harness-ts/crash-handler';
import {
  lastLeave,
  lastUpdate,
  statusById,
} from '@pkgs/matchmaking-root-harness-ts/observations';
import {
  expectLeave,
  expectUpdate,
} from '@pkgs/matchmaking-root-harness-ts/result-guards';
import { matchmaking } from '@pkgs/matchmaking-root-harness-ts/system';

const NOBODY = '00000000-0000-0000-0000-000000000000';

describe('a participant id nobody joined with', () => {
  let dispose: () => void;
  beforeAll(() => {
    dispose = registerTestCrashHandler();
  });
  afterAll(() => {
    dispose();
  });

  test('status finds nothing', async () => {
    await using s = await matchmaking.run({ seed: 'unknown-status' });
    expect(await s.read(statusById, NOBODY)).toBeNull();
  });

  test('leaving removes nothing', async () => {
    await using s = await matchmaking.run({ seed: 'unknown-leave' });
    await s.apply(leave, { participantId: NOBODY });
    expect(expectLeave(await s.read(lastLeave)).removed).toBe(false);
  });

  test('updating formulas updates nothing', async () => {
    await using s = await matchmaking.run({ seed: 'unknown-update' });
    await s.apply(updateFormulas, {
      participantId: NOBODY,
      formulas: [ratingWithin(200)],
    });
    expect(expectUpdate(await s.read(lastUpdate)).updated).toBe(false);
  });
});
