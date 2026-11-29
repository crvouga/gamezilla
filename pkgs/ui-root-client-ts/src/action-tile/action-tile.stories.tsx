import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import Example from './action-tile.example';
import { ActionTile } from './index';

const meta = {
  id: 'primitives-actiontile',
  title: 'Atoms/ActionTile',
  component: ActionTile,
  tags: ['autodocs'],
} satisfies Meta;
export default meta;

export const States: StoryObj = {
  parameters: { controls: { disable: true } },
  render: () => <Example />,
};
