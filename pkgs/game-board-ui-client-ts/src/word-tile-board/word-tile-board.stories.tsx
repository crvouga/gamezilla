import { expect, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { WordTileBoard } from './index';
import Example from './word-tile-board.example';

const meta = {
  id: 'product-wordtileboard',
  title: 'Organisms/Games/Word Tiles/Board',
  component: WordTileBoard,
  tags: ['autodocs'],
} satisfies Meta;
export default meta;

export const States: StoryObj = {
  tags: ['viewport-responsive'],
  parameters: { controls: { disable: true } },
  render: () => <Example />,
};

export const RackPlacement: StoryObj = {
  tags: ['viewport-responsive'],
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'S, 1 point' }));
    await userEvent.click(canvas.getByRole('button', { name: 'e3, empty' }));
    await expect(
      canvas.getByRole('button', { name: 'S 1, e3, tentative' })
    ).toHaveAttribute('data-state', 'tentative');
    await expect(
      canvas.getByRole('button', { name: 'S 1, e3, tentative' })
    ).toHaveFocus();
  },
};
