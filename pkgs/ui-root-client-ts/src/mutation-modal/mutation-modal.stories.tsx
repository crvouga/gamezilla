import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { advanceStoryTime, outlastLoadingDelay } from '../story-time';
import { MutationModal } from './index';
import Example, { MutationModalStateExample } from './mutation-modal.example';

const meta = {
  id: 'components-overlay-mutationmodal',
  title: 'Organisms/MutationModal',
  component: MutationModal,
  tags: ['autodocs'],
} satisfies Meta;
export default meta;

export const States: StoryObj = {
  tags: ['!manifest'],
  parameters: { controls: { disable: true } },
  render: () => <Example />,
};
type MutationArgs = {
  outcome: 'success' | 'retry';
  onOperation: (attempt: number) => void;
  onClose: () => void;
};

/** Ask for confirmation before stopping a space; each phase fades in as its own dialog. */
export const Confirm: StoryObj<MutationArgs> = {
  args: { outcome: 'success', onOperation: fn(), onClose: fn() },
  argTypes: {
    outcome: { control: 'inline-radio', options: ['success', 'retry'] },
    onOperation: { control: false },
    onClose: { control: false },
  },
  parameters: { controls: { include: ['outcome'] } },
  render: (args) => <MutationModalStateExample {...args} />,
};

/** Keep the dialog open with progress while the confirmed operation is pending. */
export const Loading: StoryObj<MutationArgs> = {
  ...Confirm,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Stop space' }));
    outlastLoadingDelay(canvasElement);
    await expect(await canvas.findByText('Stopping space…')).toBeVisible();
    await expect(args.onOperation).toHaveBeenCalledTimes(1);
    await expect(args.onOperation).toHaveBeenLastCalledWith(1);
  },
};

function advanceOperation(canvasElement: HTMLElement): void {
  advanceStoryTime(canvasElement, 900);
}

async function expectSpaceEnded(canvasElement: HTMLElement): Promise<void> {
  const canvas = within(canvasElement);
  await waitFor(() =>
    expect(canvas.getByRole('dialog', { name: 'Space stopped' })).toBeVisible()
  );
  await expect(canvas.getByRole('status')).toHaveTextContent(
    'Everyone has been returned to the lobby.'
  );
}

/** Confirm the completed operation and let the person dismiss the result. */
export const Success: StoryObj<MutationArgs> = {
  ...Confirm,
  play: async (context) => {
    await Loading.play?.(context);
    advanceOperation(context.canvasElement);
    await expectSpaceEnded(context.canvasElement);
    await expect(
      within(context.canvasElement).getByRole('button', {
        name: 'Done',
      })
    ).toBeVisible();
  },
};

/** A refused operation retains the dialog and offers a safe retry. */
export const Error: StoryObj<MutationArgs> = {
  ...Confirm,
  args: { ...Confirm.args, outcome: 'retry' },
  play: async (context) => {
    await Loading.play?.(context);
    advanceOperation(context.canvasElement);
    await expect(
      await within(context.canvasElement).findByRole('alert')
    ).toHaveTextContent('Connection interrupted. Try again.');
    await expect(
      within(context.canvasElement).getByRole('button', {
        name: 'Try again',
      })
    ).toBeVisible();
  },
};

/** Retry a refused operation from its error dialog without repeating the confirmation. */
export const Recovery: StoryObj<MutationArgs> = {
  ...Error,
  play: async (context) => {
    await Error.play?.(context);
    const canvas = within(context.canvasElement);
    await context.step('Retry the refused operation', async () => {
      await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));
      outlastLoadingDelay(context.canvasElement);
      await expect(await canvas.findByText('Stopping space…')).toBeVisible();
      await expect(context.args.onOperation).toHaveBeenLastCalledWith(2);
      advanceOperation(context.canvasElement);
      await expectSpaceEnded(context.canvasElement);
      await waitFor(() =>
        expect(canvas.queryByRole('alert')).not.toBeInTheDocument()
      );
    });
  },
};
