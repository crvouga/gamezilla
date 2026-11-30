import { expect, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import Example from './bar-surface.example';
import { BarSurface } from './index';

const meta = {
  id: 'foundations-bar-surface',
  title: 'Foundations/BarSurface',
  component: BarSurface,
  tags: ['autodocs'],
} satisfies Meta;
export default meta;

/**
 * The bar material and every shell surface made of it: the app bar, a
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
