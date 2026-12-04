import type {
  PieceName,
  Side,
} from '@pkgs/chess-board-root-harness-ts/interaction-fixtures';
import { defineParameterType } from '@pkgs/gherkin-shared-ts/registry';

const SIDES: readonly Side[] = ['White', 'Black'];
const PIECES: readonly PieceName[] = [
  'pawn',
  'knight',
  'bishop',
  'rook',
  'queen',
  'king',
];

function member<Name extends string>(
  members: readonly Name[],
  value: string
): Name {
  const found = members.find((candidate) => candidate === value);
  if (found === undefined) throw new RangeError(`Unknown chess word ${value}`);
  return found;
}

defineParameterType({
  name: 'chessSide',
  regexp: /White|Black/,
  transformer: (value: string): Side => member(SIDES, value),
});

defineParameterType({
  name: 'chessPiece',
  regexp: /pawn|knight|bishop|rook|queen|king/,
  transformer: (value: string): PieceName => member(PIECES, value),
});
