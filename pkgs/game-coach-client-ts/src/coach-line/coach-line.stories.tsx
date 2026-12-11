import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import Example from './coach-line.example';
import { CoachLine } from './index';

const meta = {
  id: 'product-coach',
  title: 'Organisms/Games/Shared/GameCoach',
  component: CoachLine,
  tags: ['autodocs'],
} satisfies Meta;
export default meta;

/** Every face the coach makes, every move grade in the coach's words, the evaluation graph and the review report. */
export const States: StoryObj = {
  parameters: { controls: { disable: true } },
  render: () => <Example />,
};
