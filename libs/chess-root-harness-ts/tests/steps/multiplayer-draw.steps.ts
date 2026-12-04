import { expect } from 'bun:test';
import { givenMultiplayerPosition } from '@libs/game-matchmaking-harness-ts/matched-game-fixtures';
import {
  acceptedMoves,
  bothBoards,
  move,
  sameBoards,
} from '@libs/game-matchmaking-harness-ts/matched-game-world';
import { Given, Then, When } from '@libs/harness-ts/define';
import type { Actor } from '@libs/harness-ts/parameter-types';
import { givenGame } from './multiplayer-world';

const DRAW_REASONS: Record<string, string> = {
  'insufficient mating material': 'insufficient material',
  'White running out of time against a bare king':
    'timeout vs insufficient material',
};

const REPETITION = ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1'];
const POSITIONS: Record<string, readonly [string, string]> = {
  stalemate: ['k7/8/1QK5/8/8/8/8/8 w - - 0 1', 'b6c7'],
  'insufficient mating material': ['7k/8/8/8/8/8/1n6/K1B5 w - - 0 1', 'c1b2'],
  'fifty moves without a pawn move or capture': [
    '7k/8/8/8/8/8/R7/K7 w - - 99 51',
    'a2b2',
  ],
};
Given(
  '{actor} and {actor} have a multiplayer position one move from {}',
  async (w, a: Actor, b: Actor, boundary: string) => {
    const game = await givenGame(w, a, b);
    if (
      boundary === 'its third appearance' ||
      boundary === 'its second appearance'
    ) {
      await acceptedMoves(
        w,
        REPETITION.slice(0, boundary === 'its third appearance' ? 7 : 3)
      );
      w.memo.set('multiplayer:boundary-move', [b, 'f6g8']);
      return;
    }
    const position = POSITIONS[boundary];
    if (position === undefined)
      throw new Error(`Unknown draw boundary ${boundary}`);
    await w.s.apply(givenMultiplayerPosition, a, {
      gameId: game.id,
      fen: position[0],
    });
    await sameBoards(w, a, b, (g) => g.fen === position[0]);
    w.memo.set('multiplayer:boundary-move', [a, position[1]]);
  }
);
function isBoundaryMove(value: unknown): value is [string, string] {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === 'string' &&
    typeof value[1] === 'string'
  );
}
When('the person whose turn it is plays that multiplayer move', async (w) => {
  const boundary = w.memo.get('multiplayer:boundary-move');
  if (!isBoundaryMove(boundary))
    throw new Error('no draw boundary move was arranged');
  const [actor, uci] = boundary;
  await move(w, actor, uci);
});
Then(
  'both people see the multiplayer game is drawn by {}',
  async (w, reason: string) => {
    const game = await bothBoards(w, (g) => g.outcome === 'draw');
    expect(game.reason).toBe(DRAW_REASONS[reason] ?? reason);
  }
);
