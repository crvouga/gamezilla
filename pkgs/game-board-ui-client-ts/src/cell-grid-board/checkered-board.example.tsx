import {
  CellGridBoard,
  type CellGridCell,
} from '@pkgs/game-board-ui-client-ts/cell-grid-board';
import { ExampleRoot } from '@pkgs/ui-root-client-ts/fixtures/example-root';
import type { JSX } from '@solidjs/web';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];
const MEN = [
  '.d.d.d.d',
  'd.d.d.d.',
  '.d.h.d.d',
  '..r.....',
  '........',
  'l.l.l.l.',
  '.l.l.l.l',
  'l.l.l.l.',
].join('');

type Square = Pick<CellGridCell, 'glyph' | 'tone' | 'emphasis' | 'identity'> & {
  readonly word: string;
};

const EMPTY: Square = {
  glyph: '',
  tone: 'open',
  emphasis: 'none',
  word: 'empty',
};
const SQUARES: Readonly<Record<string, Square>> = {
  d: { glyph: '●', tone: 'occupied', identity: 'two', word: 'dark man' },
  l: { glyph: '●', tone: 'occupied', identity: 'one', word: 'light man' },
  h: {
    glyph: '●',
    tone: 'occupied',
    identity: 'two',
    emphasis: 'pending',
    word: 'dark man, hint',
  },
  r: {
    glyph: '',
    tone: 'critical',
    emphasis: 'refused',
    word: 'refused move',
  },
};

function cells(): readonly CellGridCell[] {
  return MEN.split('').map((mark, index): CellGridCell => {
    const id = `${FILES[index % 8]}${RANKS[Math.floor(index / 8)]}`;
    const square = SQUARES[mark] ?? EMPTY;
    return {
      id,
      glyph: square.glyph,
      label: `${id}: ${square.word}`,
      tone: square.tone,
      emphasis: square.emphasis,
      identity: square.identity,
      enabled: square.identity !== undefined,
    };
  });
}

export default function CheckeredBoardExample(): JSX.Element {
  return (
    <ExampleRoot>
      <CellGridBoard
        boardTheme="checkered"
        label="Draughts board"
        testId="example-checkered"
        columnLabels={FILES}
        rowLabels={RANKS}
        cells={cells()}
      />
    </ExampleRoot>
  );
}
