import { expect, test } from 'bun:test';
import {
  givenSyntheticGameChoice,
  startSyntheticActivity,
} from '@libs/synthetic-population-harness-ts/game-choice-actions';
import { syntheticUsersCarryOn } from '@libs/synthetic-population-harness-ts/ongoing-activity-actions';
import {
  lookForMultiplayerOpponent,
  multiplayerOpponentShown,
} from '@libs/synthetic-population-harness-ts/opponent-finding-actions';
import { syntheticSpacesOf } from '@libs/synthetic-population-harness-ts/synthetic-user-reads';
import { DEFAULT_SYNTHETIC_POPULATION_CONFIG } from '@libs/synthetic-population-shared-ts/config';
import { openHarness } from './open-synthetic-population-harness';

// regression: synthetic-user-room-session-not-renewed
test('a Synthetic User that has waited in its space for longer than its Worker Lease answers a person from that space', async () => {
  await using run = await openHarness({ mode: 'fast' });
  // The literal case: it waits for a Word Tiles opponent in its own space…
  await run.apply(givenSyntheticGameChoice, 'Cedar');
  await run.apply(startSyntheticActivity, 'Word Tiles', 'Cedar');
  // …for two Worker Leases, renewing its lease all the while…
  await run.apply(
    syntheticUsersCarryOn,
    2 * DEFAULT_SYNTHETIC_POPULATION_CONFIG.leaseMs
  );
  // …when a person looks for a Connect Four opponent at 5+0.
  await run.apply(lookForMultiplayerOpponent, 'Bob', 'Connect Four', '5+0');
  const shown = await run.read((s) => multiplayerOpponentShown(s, 'Bob'));
  expect(shown?.opponent).toBe('Cedar');
  expect(shown?.afterMs ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(
    10_000
  );
  // Its space still obeys it: it changed the game there, and opened no other.
  expect(await run.read((s) => syntheticSpacesOf(s, 'Cedar'))).toEqual([
    { ended: false },
  ]);
});
