import { playMultiplayerMove } from '@libs/chess-root-harness-ts/chess-multiplayer-board';
import {
  acceptedMoves,
  matchedGameOf,
  pairMatchedGame,
  rememberBoardBeforeMove,
  resignedBySecond,
} from '@libs/game-matchmaking-harness-ts/matched-game-world';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import { multiplayerPeople } from './multiplayer-people';

export function givenGame(
  w: HarnessWorld,
  white = 'alice',
  black = 'bob',
  timeControl = '5+0'
) {
  return pairMatchedGame(w, {
    people: multiplayerPeople,
    first: white,
    second: black,
    timeControl,
  });
}

export async function playOnOwnBoard(
  w: HarnessWorld,
  actor: string,
  uci: string
) {
  const game = await matchedGameOf(w, actor);
  rememberBoardBeforeMove(w, game);
  await w.s.apply(playMultiplayerMove, actor, {
    gameId: game.id,
    revision: game.revision,
    uci,
    requestId: `move-${game.id}-${actor}-${String(game.revision)}-${uci}`,
  });
}

export async function givenBegunGame(
  w: HarnessWorld,
  white = 'alice',
  black = 'bob',
  timeControl = '5+0'
) {
  await givenGame(w, white, black, timeControl);
  await acceptedMoves(w, ['e2e4', 'e7e5']);
}

export async function givenOverGame(
  w: HarnessWorld,
  white = 'alice',
  black = 'bob',
  timeControl = '5+0'
) {
  await givenBegunGame(w, white, black, timeControl);
  return resignedBySecond(w);
}
