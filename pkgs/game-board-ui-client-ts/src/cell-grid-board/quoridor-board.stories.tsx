import { expect, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { CellGridBoard, type CellGridCell } from './index';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
const RANKS = ['9', '8', '7', '6', '5', '4', '3', '2', '1'];

const MARKS: Readonly<Record<string, Partial<CellGridCell>>> = {
  e3: { glyph: '●', tone: 'occupied', identity: 'one' },
  e7: { glyph: '◆', tone: 'occupied', identity: 'two' },
  c5: { glyph: '▲', tone: 'occupied', identity: 'three' },
  g5: { glyph: '■', tone: 'occupied', identity: 'four' },
  e4: { glyph: '○', emphasis: 'preview' },
  d3: { glyph: '○', emphasis: 'preview' },
  f3: { glyph: '○', emphasis: 'preview' },
  e2: { glyph: '○', emphasis: 'preview' },
  d6: { wall: 'h' },
  f6: { wall: 'v' },
  b2: { previewWall: 'h' },
  g2: { wall: 'h', previewWall: 'v', emphasis: 'refused' },
};

const cells: readonly CellGridCell[] = RANKS.flatMap((rank) =>
  FILES.map((file) => ({
    id: file + rank,
    glyph: '',
    label: file + rank,
    tone: 'open' as const,
    enabled: true,
    goal: rank === '9',
    ...MARKS[file + rank],
  }))
);

export default {
  id: 'organisms-games-gamequoridorboard',
  title: 'Organisms/Games/Quoridor/Board',
  component: CellGridBoard,
  tags: ['autodocs'],
} satisfies Meta;

/**
 * Every mark the board draws: the four pawns, where one may step, a goal
 * row, two walls in place, one proposed and one refused.
 */
export const States: StoryObj = {
  parameters: { controls: { disable: true } },
  render: () => (
    <CellGridBoard
      boardTheme="quoridor"
      fill
      label="Quoridor board"
      testId="quoridor"
      columnLabels={FILES}
      rowLabels={RANKS}
      cells={cells}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('quoridor-cell-d6')).toHaveAttribute(
      'data-wall',
      'h'
    );
    await expect(canvas.getByTestId('quoridor-cell-b2')).toHaveAttribute(
      'data-preview-wall',
      'h'
    );
  },
};
