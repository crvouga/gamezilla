import { present } from '@pkgs/assert-root-shared-ts/present';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { gameSides, winningSides } from '@pkgs/turn-game-shared-ts/game-rules';
import type { TurnHarnessGame } from './harness-game';
import { playedRulesOf } from './played-rules';

export function assertOptionalLines(
  game: TurnHarnessGame,
  fail: (problem: string) => void
): void {
  const cannotWin = game.fixtures.secondSideCannotWin;
  if (cannotWin !== undefined) assertCannotWinLine(game, cannotWin, fail);
  const drawn = game.fixtures.drawByRules;
  if (drawn !== undefined) assertDrawingLine(game, drawn, fail);
  const shared = game.fixtures.sharedVictories;
  if (shared !== undefined) {
    assertVictoryLine(game, shared.shared, ['white', 'red'], fail);
    assertVictoryLine(game, shared.alone, ['red'], fail);
  }
}

function assertCannotWinLine(
  game: TurnHarnessGame,
  line: readonly string[],
  fail: (problem: string) => void
): void {
  const rules = playedRulesOf(game);
  if ((line.length - 1) % gameSides(rules).length !== 0)
    fail(
      'the line where the second side cannot win must end with the first side'
    );
  let position = rules.initial();
  let history = '';
  const actions: string[] = [];
  for (const action of line) {
    const played = rules.play(position, action, history, actions);
    if (played === null || played.winner !== null)
      return fail(
        `the line where the second side cannot win stops at ${action}`
      );
    position = played.position;
    history = played.history;
    actions.push(action);
  }
  for (const ply of [line.length - 1, line.length]) {
    const at = rules.replay(line, ply);
    if (rules.canWin(at, 'black') || !rules.canWin(at, 'white'))
      fail(
        `after ${String(ply)} moves the second side can win, or the first cannot`
      );
  }
}

function assertVictoryLine(
  game: TurnHarnessGame,
  line: readonly string[],
  winners: readonly GameSide[],
  fail: (problem: string) => void
): void {
  const rules = playedRulesOf(game);
  const sides = gameSides(game.shared.turnGame.rules);
  if (sides.length !== 4) fail('shared victories are named for four seats');
  let position = rules.initial();
  let history = '';
  let mover: GameSide = present(sides[0], 'the first side');
  const actions: string[] = [];
  for (const [index, action] of line.entries()) {
    const played = rules.play(position, action, history, actions);
    const last = index === line.length - 1;
    if (played === null || (played.winner !== null) !== last)
      return fail(
        `the known victory of ${winners.join(' and ')} stops at ${action}`
      );
    if (played.winner !== null) {
      if (mover !== sides[3])
        fail(
          `the known victory of ${winners.join(' and ')} is not won on the fourth side's move`
        );
      const won = winningSides(played.winner, sides);
      if (won.join() !== winners.join())
        fail(
          `the known victory of ${winners.join(' and ')} goes to ${won.join(' and ')}`
        );
    }
    position = played.position;
    history = played.history;
    mover = played.turn;
    actions.push(action);
  }
}

function assertDrawingLine(
  game: TurnHarnessGame,
  line: readonly string[],
  fail: (problem: string) => void
): void {
  const rules = playedRulesOf(game);
  let position = rules.initial();
  let history = '';
  const actions: string[] = [];
  for (const [index, action] of line.entries()) {
    const played = rules.play(position, action, history, actions);
    const last = index === line.length - 1;
    if (played === null || played.winner !== (last ? 'draw' : null))
      return fail(
        `the line its rules draw ${last ? 'does not draw' : 'stops'} at ${action}`
      );
    position = played.position;
    history = played.history;
    actions.push(action);
  }
}
