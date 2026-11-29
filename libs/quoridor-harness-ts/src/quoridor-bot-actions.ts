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

/** The person playing against the bots; South is the first bot. */
const PLAYER = 'alice';
const SOUTH = 0;
/** Walls far from every path to the goal, for the person's first turns. */
const OUT_OF_THE_WAY = ['a1h', 'g1h', 'a8h', 'g8h', 'c1h'];
const BOT_TURN_MS = 1000;
const MOST_TURNS = 60;

/** Whether South, to move, can reach its goal with one pawn move. */
function southOneMoveAway(game: Quoridor): boolean {
  if (game.winner !== null || game.turn !== SOUTH) return false;
  return pawnMoves(game, SOUTH).some((cell) => quoridorGoal(game, SOUTH, cell));
}

/** The person's turn: a wall out of the way, or else a step of her own pawn. */
function playersMove(game: Quoridor, placed: number): string {
  const wall = OUT_OF_THE_WAY[placed];
  if (wall !== undefined && (game.remaining[game.turn] ?? 0) > 0) return wall;
  const step = pawnMoves(game).find(
    (cell) => !quoridorGoal(game, game.turn, cell)
  );
  if (step === undefined) throw new Error(`${PLAYER} has no move to wait with`);
  return quoridorCellName(step);
}

/**
 * Ordinary turns bring the South bot one move from the selected goal: the
 * person playing against the bots spends her turns out of its way, every
 * other side is a bot of its own, and play goes on until South is to move
 * one pawn move from victory.
 */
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
