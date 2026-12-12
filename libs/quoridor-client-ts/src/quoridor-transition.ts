import {
  type Quoridor,
  quoridorCellName,
} from '@libs/quoridor-shared-ts/quoridor';
import type { BoardMove } from '@pkgs/quoridor-board-client-ts/surface';
import { type Accessor, createMemo } from 'solid-js';

function nextMove(
  before: Quoridor | undefined,
  after: Quoridor,
  training: boolean
): BoardMove | null {
  if (!before || before.mode !== after.mode) return null;
  const count = after.actions.length - before.actions.length;
  if (!matchesTurn(before, after, count, training)) return null;
  const action = after.actions[before.actions.length];
  if (!action || action === 'pass') return null;
  if (action.length === 3)
    return {
      kind: 'wall',
      anchor: action.slice(0, 2),
      horizontal: action.endsWith('h'),
    };
  const from = before.pawns[before.turn];
  return from === undefined
    ? null
    : { kind: 'pawn', from: quoridorCellName(from), to: action };
}

export function createQuoridorTransition(
  game: Accessor<Quoridor>,
  training: Accessor<boolean>
) {
  return createMemo<{ game: Quoridor; move: BoardMove | null }>((previous) => {
    const current = game();
    return {
      game: current,
      move: nextMove(previous?.game, current, training()),
    };
  });
}

function matchesTurn(
  before: Quoridor,
  after: Quoridor,
  count: number,
  training: boolean
) {
  return (
    (count === 1 || (training && count === before.pawns.length)) &&
    before.actions.every((action, index) => action === after.actions[index])
  );
}
