import { pairGameOpponents } from '@libs/game-matchmaking-harness-ts/multiplayer-fixtures';
import { waitingSearchCount } from '@libs/game-matchmaking-harness-ts/multiplayer-reads';
import { OPPONENT_SEARCH_RADIUS } from '@libs/game-matchmaking-search-shared-ts/search-config';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';

const SECOND_MS = 1000;

const WIDEST_RANGE_MS =
  ((OPPONENT_SEARCH_RADIUS.maxRadius - OPPONENT_SEARCH_RADIUS.baseRadius) /
    OPPONENT_SEARCH_RADIUS.radiusGrowthPerSecond) *
    SECOND_MS +
  SECOND_MS;

const PAIRING_ROUNDS = Math.ceil(WIDEST_RANGE_MS / SECOND_MS) + 1;

export async function pairUp(w: HarnessWorld): Promise<void> {
  for (let round = 0; round < PAIRING_ROUNDS; round++) {
    await w.s.apply(pairGameOpponents, 'alice', true);
    if (round * SECOND_MS >= WIDEST_RANGE_MS) return;
    if ((await w.s.read(waitingSearchCount)) === 0) return;
    await w.s.advanceTime(SECOND_MS);
  }
}
