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
  const look = (tag: string) =>
    w.s.read(async (s: any) => {
      const { actorUi } = await import('@libs/harness-ts/actor-ui');
      for (const who of [white, black]) {
        const u = await actorUi(s, who);
        const sc = u.get('multiplayer-screen');
        process.stdout.write('DBG ' + tag + ' ' + who + ' ' + String(await sc.isVisible()) + ' ' + String(await sc.attribute('data-stage').catch(() => '?')) + ' menu=' + String(await u.get('game-choice-multiplayer').isVisible()) + ' ' + String(await s.actors.get(who).currentPath()) + '\n');
      }
    }).catch((e) => process.stdout.write('DBG ' + String(e) + '\n'));
  await givenGame(w, white, black, timeControl);
  await look('paired');
  await acceptedMoves(w, ['e2e4', 'e7e5']);
  await look('moved');
  const r = await resignedBySecond(w);
  await look('resigned');
  return r;
}
