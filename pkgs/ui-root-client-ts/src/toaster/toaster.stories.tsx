import { expect, userEvent, waitFor, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { ToastProvider } from './index';
import Example from './toaster.example';

const meta = {
  id: 'components-feedback-toaster',
  title: 'Molecules/Toaster',
  component: ToastProvider,
  tags: ['autodocs'],
} satisfies Meta;
export default meta;

export const States: StoryObj = {
  parameters: { controls: { disable: true } },
  render: () => <Example />,
};

/** A failure stays until it is retried or dismissed. */
export const FailureWithRetry: StoryObj = {
  parameters: { controls: { disable: true } },
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Failure with retry' })
    );
    await waitFor(() =>
      expect(within(document.body).getByTestId('toast-retry')).toBeVisible()
    );
  },
};
