import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import Example from './bottom-tab-bar.example';
import { BottomTabBar } from './index';

const meta = {
  id: 'layouts-bottomtabbar',
  title: 'Organisms/BottomTabBar',
  component: BottomTabBar,
  tags: ['autodocs'],
} satisfies Meta;
export default meta;

export const States: StoryObj = {
  parameters: { controls: { disable: true } },
  render: () => <Example />,
};
