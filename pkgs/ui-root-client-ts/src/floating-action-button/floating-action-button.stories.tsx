import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import Example from './floating-action-button.example';
import { FloatingActionButton } from './index';

const meta = {
  id: 'components-inputs-floatingactionbutton',
  title: 'Molecules/FloatingActionButton',
  component: FloatingActionButton,
  tags: ['autodocs'],
} satisfies Meta;
export default meta;

export const States: StoryObj = {
  parameters: { controls: { disable: true } },
  render: () => <Example />,
};

/** The action is under way: a spinner takes the icon's place. */
export const Loading: StoryObj = {
  parameters: { layout: 'padded' },
  render: () => <FloatingActionButton aria-label="Saving" loading />,
};
