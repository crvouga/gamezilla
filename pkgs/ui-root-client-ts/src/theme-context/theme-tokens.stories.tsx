import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { ThemeProvider } from './index';
import Example, { RethemeExample } from './theme-tokens.example';

const meta = {
  id: 'foundations-theme-tokens',
  title: 'Foundations/ThemeTokens',
  component: ThemeProvider,
  tags: ['autodocs'],
} satisfies Meta;
export default meta;

export const States: StoryObj = {
  parameters: { controls: { disable: true } },
  render: () => <Example />,
};

/** Six primitives overridden on the document root; every role follows. */
export const Retheme: StoryObj = {
  parameters: { controls: { disable: true } },
  render: () => <RethemeExample />,
};
