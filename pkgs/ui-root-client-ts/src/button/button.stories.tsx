import { useArgs } from 'storybook/preview-api';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { StackHorizontal } from '../stack';
import Example from './button.example';
import { Button } from './index';

const meta = {
  id: 'components-inputs-button',
  title: 'Atoms/Button',
  component: Button,
  tags: ['autodocs'],
  parameters: { test: { restoreMocks: false } },
  args: { onClick: fn() },
  argTypes: {
    title: { control: 'text' },
    intent: { control: 'select', options: ['primary', 'neutral', 'danger'] },
    variant: { control: 'select', options: ['solid', 'outline', 'ghost'] },
    size: { control: 'select', options: ['sm', 'md', 'lg'] },
    disabled: { control: 'boolean' },
    loading: { control: 'boolean' },
    loadingLabel: { control: 'text' },
    onClick: { control: false },
  },
  render: (args) => <Button {...args} />,
} satisfies Meta<typeof Button>;
export default meta;

export const States: StoryObj = {
  tags: ['!manifest'],
  parameters: { controls: { disable: true } },
  render: () => <Example />,
};

/**
 * Use one primary button for the main action in a view; choose neutral intent
 * for alternatives. Controls explore the same production prop contract.
 * @summary The main action in a view
 */
export const Interactive: StoryObj<typeof meta> = {
  parameters: { layout: 'padded' },
  args: { title: 'Save', intent: 'primary', size: 'md', variant: 'solid' },
  render: (args) => (
    <StackHorizontal>
      <Button {...args} />
    </StackHorizontal>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole('button', { name: 'Save' });
    button.focus();
    await expect(button).toHaveFocus();
  },
};
/** Keep the action visible but unavailable until its prerequisites are met. */
export const Disabled: StoryObj<typeof meta> = {
  parameters: { layout: 'padded' },
  args: { title: 'Save', disabled: true },
};
/** Prevent duplicate submissions and show progress while saving. */
export const Loading: StoryObj<typeof meta> = {
  parameters: { layout: 'padded' },
  args: { title: 'Save', loading: true, loadingLabel: 'Saving…' },
};
/** Uses the same args update channel as Controls and keeps a single Solid mount. */
export const ArgUpdates: StoryObj<typeof meta> = {
  parameters: { layout: 'padded' },
  tags: ['!manifest'],
  args: { title: 'Change label' },
  render: (args) => {
    const [, updateArgs] = useArgs();
    return (
      <Button
        {...args}
        onClick={() => {
          args.onClick?.();
          updateArgs({ title: 'Updated label' });
        }}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Change label' }));
    await waitFor(() =>
      expect(
        canvas.getByRole('button', { name: 'Updated label' })
      ).toBeInTheDocument()
    );
    await expect(canvas.getAllByRole('button')).toHaveLength(1);
  },
};
