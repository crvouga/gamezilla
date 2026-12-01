import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { DiscDropBoard } from './index';

const meta = {
  id: 'product-discdropboard',
  title: 'Organisms/Games/Connect Four/Board',
  component: DiscDropBoard,
  tags: ['autodocs'],
  args: {
    cells: Array.from({ length: 42 }, () => 0),
    columns: 7,
    rows: 6,
    active: 1,
    winning: [],
    interactive: true,
    label: 'Four in a row',
    testId: 'disc-story',
    columnTestId: (column: number) => `column-${column}`,
    cellLabel: (column: number, row: number, disc: number) =>
      `Column ${column + 1}, row ${row + 1}: ${disc || 'empty'}`,
    columnLabel: (column: number, occupied: number, full: boolean) =>
      `Column ${column + 1}, ${occupied} discs${full ? ', full' : ''}`,
    onDrop: fn(),
  },
  argTypes: {
    onDrop: { control: false },
    columnTestId: { control: false },
    cellLabel: { control: false },
    columnLabel: { control: false },
  },
} satisfies Meta<typeof DiscDropBoard>;
export default meta;
export const Empty: StoryObj<typeof meta> = {};
export const Disabled: StoryObj<typeof meta> = { args: { interactive: false } };
export const Winning: StoryObj<typeof meta> = {
  args: {
    cells: [1, 1, 1, 1, ...Array.from({ length: 38 }, () => 0)],
    winning: [0, 1, 2, 3],
    lastCell: 3,
    interactive: false,
  },
};

export const Activate: StoryObj<typeof meta> = {
  play: async ({ canvasElement, args, step }) => {
    const column = within(canvasElement).getByRole('button', {
      name: 'Column 1, 0 discs',
    });
    await step(
      'Activate a column and expose its zero-based index',
      async () => {
        await userEvent.click(column);
        await expect(args.onDrop).toHaveBeenCalledTimes(1);
        await expect(args.onDrop).toHaveBeenCalledWith(0);
      }
    );
  },
};

/** Keep the keyboard destination visible after the pointer leaves another column. */
export const KeyboardAndPointer: StoryObj<typeof meta> = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const focused = canvas.getByTestId('column-2');
    const hovered = canvas.getByTestId('column-5');
    await userEvent.click(focused);
    await userEvent.hover(hovered);
    await expect(canvas.getByTestId('disc-story')).toHaveAttribute(
      'data-preview-cell',
      '5'
    );
    await userEvent.unhover(hovered);
    await expect(focused).toHaveFocus();
    await expect(canvas.getByTestId('disc-story')).toHaveAttribute(
      'data-preview-cell',
      '2'
    );
    await userEvent.keyboard('{ArrowRight}');
    await expect(canvas.getByTestId('column-3')).toHaveFocus();
    await expect(canvas.getByTestId('disc-story')).toHaveAttribute(
      'data-preview-cell',
      '3'
    );
    await userEvent.hover(hovered);
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByTestId('disc-story')).toHaveAttribute(
      'data-preview-cell',
      '3'
    );
  },
};

/** A legal midgame shows both stamped seats and deep empty sockets at phone width. */
export const MoldedRack: StoryObj<typeof meta> = {
  tags: ['viewport-responsive'],
  args: {
    cells: [
      ...Array.from({ length: 21 }, () => 0),
      0,
      0,
      0,
      2,
      0,
      0,
      0,
      0,
      0,
      1,
      1,
      2,
      0,
      0,
      0,
      1,
      2,
      1,
      2,
      0,
      0,
    ],
    lastCell: 31,
  },
};
