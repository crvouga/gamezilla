import { expect } from 'bun:test';
import { viewerOf } from '@libs/game-matchmaking-harness-ts/matched-game-world';
import { multiplayerBoardShown } from '@libs/game-matchmaking-harness-ts/multiplayer-board';
import { shownEarlierPosition } from '@libs/game-matchmaking-harness-ts/multiplayer-review';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';

const reviewingKey = (person: string) => `matched-game:reviewing:${person}`;

export function markReviewing(
  w: HarnessWorld,
  person: string,
  reviewing: boolean
): void {
  if (reviewing) w.memo.set(reviewingKey(person), true);
  else w.memo.delete(reviewingKey(person));
}

export function reviewsEarlierPosition(
  w: HarnessWorld,
  person: string
): boolean {
  return w.memo.has(reviewingKey(person));
}

export async function boardTakesNoMove(w: HarnessWorld, person: string) {
  const device = viewerOf(w, person);
  expect(await w.s.read(shownEarlierPosition, device)).not.toBeNull();
  expect((await w.s.read(multiplayerBoardShown, device)).boardTakesMoves).toBe(
    false
  );
}
