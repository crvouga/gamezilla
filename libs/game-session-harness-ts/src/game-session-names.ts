import type { GameSessionSide } from '@libs/game-session-shared-ts/game-session-state';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { gameSessionSeatName } from './game-session-reads';

/** What the seat of `side` calls whoever holds it on `actor`'s screen. */
export async function readGameSessionName(
  s: ProductHarness,
  actor: string,
  side: GameSessionSide
): Promise<string | null> {
  return gameSessionSeatName(s, actor, side);
}
