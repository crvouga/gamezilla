import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { ThemeProvider } from './index';
import Example from './retheme.example';

const meta = {
  id: 'foundations-retheme',
  title: 'Foundations/Retheme',
  component: ThemeProvider,
  tags: ['autodocs'],
} satisfies Meta;
export default meta;

export const Palettes: StoryObj = {
  parameters: { controls: { disable: true } },
  render: () => <Example />,
};
