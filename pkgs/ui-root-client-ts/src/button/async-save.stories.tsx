import { useTimers } from '@pkgs/clock-client-ts/solid';
import { useMutationButton } from '@pkgs/ui-root-client-ts/use-mutation-button';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { advanceStoryTime, outlastLoadingDelay } from '../story-time';
import { Button } from './index';

export default {
  id: 'patterns-asynchronous-save',
  title: 'Organisms/Patterns/Asynchronous save',
  component: Button,
  tags: ['autodocs'],
  parameters: { controls: { disable: true } },
} satisfies Meta<typeof Button>;

/**
 * The button shows a spinner while the save runs, then goes back to its label.
 * The outcome is a toast, so the button never changes shape.
 */
export const Saved: StoryObj = {
  render: () => {
    const timers = useTimers();
    const save = useMutationButton({
      operation: () =>
        new Promise<void>((resolve) => {
          timers.setTimeout(resolve, 1000);
        }),
      labels: {
        idle: 'Save',
        loading: 'Saving…',
        success: 'Saved',
        error: "Couldn't save",
      },
    });
    return <Button {...save.buttonProps} />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    outlastLoadingDelay(canvasElement);
    await waitFor(() =>
      expect(canvas.getByRole('button')).toHaveAttribute('aria-busy', 'true')
    );
    advanceStoryTime(canvasElement, 1000);
    await waitFor(() =>
      expect(within(document.body).getByTestId('toast')).toHaveTextContent(
        'Saved'
      )
    );
    await expect(canvas.getByRole('button')).toHaveTextContent('Save');
  },
};

/** A failure is a toast that offers to try again; the button stays as it was. */
export const Failed: StoryObj = {
  render: () => {
    const timers = useTimers();
    const save = useMutationButton({
      operation: () =>
        new Promise<void>((_, reject) => {
          timers.setTimeout(() => reject(new Error('Offline')), 1000);
        }),
      labels: {
        idle: 'Save',
        loading: 'Saving…',
        success: 'Saved',
        error: "Couldn't save",
      },
    });
    return <Button {...save.buttonProps} />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    advanceStoryTime(canvasElement, 1000);
    await waitFor(() =>
      expect(within(document.body).getByTestId('toast')).toHaveTextContent(
        "Couldn't save"
      )
    );
    await expect(
      within(document.body).getByTestId('toast-retry')
    ).toBeVisible();
    await expect(canvas.getByRole('button')).toHaveTextContent('Save');
  },
};
