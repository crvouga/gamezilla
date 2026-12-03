import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import Example from './cell-grid-board.example';
import { CellGridBoard } from './index';

const meta = {
  id: 'product-cellgridboard',
  title: 'Organisms/Games/Battleship/Board',
  component: CellGridBoard,
  tags: ['autodocs'],
} satisfies Meta;
export default meta;

export const States: StoryObj = {
  tags: ['viewport-responsive'],
  parameters: { controls: { disable: true } },
  render: () => <Example />,
};
