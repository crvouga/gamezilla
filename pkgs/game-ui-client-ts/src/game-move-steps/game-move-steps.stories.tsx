import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import Example from './game-move-steps.example';
import { GameMoveSteps } from './index';

const meta = {
  id: 'organisms-game-move-steps',
  title: 'Organisms/Games/Shared/GameMoveSteps',
  component: GameMoveSteps,
  tags: ['autodocs'],
} satisfies Meta;
export default meta;

export const States: StoryObj = {
  parameters: { controls: { disable: true } },
  render: () => <Example />,
};
