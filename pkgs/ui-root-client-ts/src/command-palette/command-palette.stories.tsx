import { expect, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import Example from './command-palette.example';
import { CommandPalette } from './index';

const meta = {
  id: 'components-overlay-commandpalette',
  title: 'Organisms/CommandPalette',
  component: CommandPalette,
  tags: ['autodocs'],
} satisfies Meta;
export default meta;

export const States: StoryObj = {
  parameters: { controls: { disable: true } },
  render: () => <Example />,
};

/** A chosen command is still running: its row and the search field wait. */
export const Loading: StoryObj = {
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button'));
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await page.findByText('Slow async command (1s)'));
    const dialog = await page.findByRole('dialog');
    await expect(
      dialog.querySelector('[data-component="Spinner"]')
    ).toBeInTheDocument();
  },
};
