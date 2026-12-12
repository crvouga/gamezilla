import { expect, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import type {
  WordTileBoardCell,
  WordTileSquare,
} from '../word-tile-board/index';
import { WordTileBlankContext } from './word-tile-blank-context';

const DOUBLE_LETTERS = new Set([96, 98, 126, 128]);

const SQUARE_TEXT: Record<WordTileSquare, string> = {
  DL: '2L',
  TL: '3L',
  DW: '2W',
  TW: '3W',
  start: '★',
};

function squareAt(index: number): WordTileSquare | null {
  if (index === 112) return 'start';
  return DOUBLE_LETTERS.has(index) ? 'DL' : null;
}

function cells(blank: number): readonly WordTileBoardCell[] {
  return Array.from({ length: 225 }, (_, index) => {
    const id = `${String.fromCharCode(97 + (index % 15))}${Math.floor(index / 15) + 1}`;
    const letter = index === blank ? 'A' : index === 111 ? 'C' : '';
    return {
      id,
      letter,
      points: index === blank ? 0 : letter === 'C' ? 3 : null,
      square: squareAt(index),
      state: index === blank ? 'tentative' : letter ? 'committed' : 'empty',
      label:
        index === blank
          ? `A 0, ${id}, tentative blank`
          : `${id}, ${letter || 'empty'}`,
      enabled: false,
    };
  });
}

const meta = {
  id: 'games-word-tiles-blank-context',
  title: 'Organisms/Games/Word Tiles/Blank context',
  component: WordTileBlankContext,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  args: {
    cells: cells(112),
    index: 112,
    summary: 'Scores: Amber 42, Teal 24',
    squareText: (square) => SQUARE_TEXT[square],
    testId: 'blank-story',
  },
  argTypes: { cells: { control: false }, squareText: { control: false } },
} satisfies Meta<typeof WordTileBlankContext>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The assignment context keeps the blank, nearby committed tile and scores visible, and names bonus squares as the board does. */
export const Centre: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText('Blank at h8. Scores: Amber 42, Teal 24')
    ).toBeVisible();
    await expect(canvas.getByText('Nearby squares: e7 to k9')).toBeVisible();
    await expect(
      canvas.getByLabelText('A 0, h8, tentative blank')
    ).toBeVisible();
    await expect(canvas.getByLabelText('g8, C')).toBeVisible();
    await expect(canvas.getAllByText('2L')).toHaveLength(4);
    await expect(canvas.queryByText('DL')).not.toBeInTheDocument();
    await expect(canvas.queryByRole('button')).not.toBeInTheDocument();
  },
};

/** At the top-left edge the neighborhood remains a complete three-by-seven grid. */
export const TopLeft: Story = {
  args: { cells: cells(0), index: 0 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Nearby squares: a1 to g3')).toBeVisible();
    await expect(
      canvas.getByLabelText('A 0, a1, tentative blank')
    ).toBeVisible();
  },
};

/** Four scores and a long next-action explanation wrap beside a bottom-right blank. */
export const BottomRightLongSummary: Story = {
  args: {
    cells: cells(224),
    index: 224,
    summary:
      'Scores: Amber 142, Teal 124, Violet 118, Coral 106. Choose a letter to continue building your word; the blank always scores zero points.',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Nearby squares: i13 to o15')).toBeVisible();
    await expect(
      canvas.getByLabelText('A 0, o15, tentative blank')
    ).toBeVisible();
  },
};
