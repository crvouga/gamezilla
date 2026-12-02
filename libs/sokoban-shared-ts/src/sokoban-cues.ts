import type {
  GameCueTransition,
  TableCue,
} from '@pkgs/turn-game-shared-ts/game-cue';
import { validateSokobanDefinition } from './sokoban-definition';
import { decodeSokobanPosition } from './sokoban-position';
import {
  type SokobanBoard,
  type SokobanPosition,
  squareAt,
} from './sokoban-types';

function cratesHome(board: SokobanBoard, position: SokobanPosition): number {
  return position.crates.filter((crate) => squareAt(board, crate) === 'goal')
    .length;
}

export function sokobanCues(
  transition: GameCueTransition
): readonly TableCue[] {
  const { before, after, definition } = transition;
  if (before === null || definition === undefined) return [];
  const board = validateSokobanDefinition(definition);
  if (!board.valid) return [];
  const from = decodeSokobanPosition(board.value, before);
  const to = decodeSokobanPosition(board.value, after);
  if (!from.valid || !to.valid || to.value.moves !== from.value.moves + 1)
    return [];
  if (to.value.pushes === from.value.pushes) return ['move'];
  return cratesHome(board.value, to.value) > cratesHome(board.value, from.value)
    ? ['crate-home']
    : ['push'];
}
