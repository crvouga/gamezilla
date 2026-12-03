import { readGameSessionScreen } from '@libs/game-session-harness-ts/game-session-screen';
import { configureGameSession } from '@libs/game-session-harness-ts/game-session-ui';
import { scenarioAction } from '@libs/harness-ts/actor-ui';
import {
  decodeQuoridor,
  pawnMoves,
  type Quoridor,
  type QuoridorMode,
  quoridorCellName,
  quoridorGoal,
} from '@libs/quoridor-shared-ts/quoridor';
import { establishQuoridor } from './quoridor-actions';

const PLAYER = 'alice';
const SOUTH = 0;
const OUT_OF_THE_WAY = ['a1h', 'g1h', 'a8h', 'g8h', 'c1h'];
const BOT_TURN_MS = 1000;
const MOST_TURNS = 60;

function southOneMoveAway(game: Quoridor): boolean {
  if (game.winner !== null || game.turn !== SOUTH) return false;
  return pawnMoves(game, SOUTH).some((cell) => quoridorGoal(game, SOUTH, cell));
}

function playersMove(game: Quoridor, placed: number): string {
  const wall = OUT_OF_THE_WAY[placed];
  if (wall !== undefined && (game.remaining[game.turn] ?? 0) > 0) return wall;
  const step = pawnMoves(game).find(
    (cell) => !quoridorGoal(game, game.turn, cell)
  );
  if (step === undefined) throw new Error(`${PLAYER} has no move to wait with`);
  return quoridorCellName(step);
}

export const establishQuoridorBotVictory = scenarioAction({
  name: 'establishQuoridorBotVictory',
  act: async (s, mode: QuoridorMode) => {
    await Promise.resolve(
      establishQuoridor.act(s, {
        mode,
        first: 'bot',
        second: PLAYER,
        third: 'bot',
        fourth: 'bot',
      })
    );
    let placed = 0;
    for (let turn = 0; turn < MOST_TURNS; turn += 1) {
      const screen = await readGameSessionScreen(s, PLAYER);
      if (screen?.current == null) throw new Error('No Quoridor game');
      const game = decodeQuoridor(screen.position);
      if (game.winner !== null)
        throw new Error(
          'The Quoridor game ended before South was one move away'
        );
      if (southOneMoveAway(game)) return;
      if (screen.current.turn === screen.mySide) {
        await configureGameSession(s, PLAYER, {
          operation: 'move',
          uci: playersMove(game, placed),
          ply: screen.current.moves.length,
        });
        placed += 1;
      } else await s.session.advanceTime(BOT_TURN_MS);
    }
    throw new Error('South never came one pawn move from victory');
  },
});

export const playQuoridorBot = scenarioAction({
  name: 'playQuoridorBot',
  act: (s) => s.session.advanceTime(BOT_TURN_MS),
});
