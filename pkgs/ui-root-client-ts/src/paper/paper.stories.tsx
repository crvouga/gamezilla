import { expect, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { Paper } from './index';
import Example from './paper.example';

const meta = {
  id: 'foundations-paper',
  title: 'Foundations/Paper',
  component: Paper,
  tags: ['autodocs'],
} satisfies Meta;
export default meta;

/**
 * The paper material and every shell surface cut from it: the app bar, a
 * space's taped bar, the live pill and the phone's tab bar.
 */
export const States: StoryObj = {
  parameters: { controls: { disable: true } },
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getAllByRole('button', { name: 'Return to Chess, your turn' })
    ).toHaveLength(2);
    await expect(canvas.getAllByRole('banner').length).toBeGreaterThan(2);
  },
};
