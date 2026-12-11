import { Handles } from '@libs/test-ids-shared-ts/handles';
import {
  LoggerProvider,
  type LoggerProviderProps,
} from '@pkgs/logger-client-ts/solid';
import { outlastLoadingDelay } from '@pkgs/ui-root-client-ts/story-time';
import { expect, fn, userEvent, within } from 'storybook/test';
import {
  createJSXDecorator,
  type Meta,
  type StoryObj,
} from 'storybook-solidjs-vite';
import { SignOutConfirmationModal } from './sign-out-confirmation-modal';

type Logger = LoggerProviderProps['value'];

const SILENT_LOGGER: Logger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
  child: () => SILENT_LOGGER,
};

const withLogger = createJSXDecorator((Story) => (
  <LoggerProvider value={SILENT_LOGGER}>
    <Story />
  </LoggerProvider>
));

const meta = {
  id: 'screens-account-sign-out',
  title: 'Screens/Account/Sign out',
  component: SignOutConfirmationModal,
  tags: ['autodocs'],
  decorators: [withLogger],
  parameters: { appRouter: true },
  args: {
    visible: true,
    onClose: fn(),
    signOut: fn(async () => undefined),
  },
} satisfies Meta<typeof SignOutConfirmationModal>;
export default meta;
type Story = StoryObj<typeof meta>;

async function confirmSignOut(canvasElement: HTMLElement): Promise<void> {
  const body = within(canvasElement.ownerDocument.body);
  await userEvent.click(await body.findByTestId(Handles.authSignOutConfirm));
}

/** Sign out (this device only) is confirm-first and says its scope. */
export const Confirm: Story = {};

/** Confirmed: the dialog waits while this device signs out. */
export const SigningOut: Story = {
  args: { signOut: fn(() => Promise.withResolvers<void>().promise) },
  play: async ({ args, canvasElement }) => {
    await confirmSignOut(canvasElement);
    outlastLoadingDelay(canvasElement);
    await expect(args.signOut).toHaveBeenCalledOnce();
    await expect(
      await within(canvasElement.ownerDocument.body).findByText('Signing out…')
    ).toBeVisible();
  },
};

/** Signed out: the outcome says only this device was signed out. */
export const SignedOut: Story = {
  play: async ({ args, canvasElement }) => {
    await confirmSignOut(canvasElement);
    await expect(args.signOut).toHaveBeenCalledOnce();
    await expect(
      await within(canvasElement.ownerDocument.body).findByTestId(
        Handles.authSignedOut
      )
    ).toBeVisible();
  },
};

/** Signing out failed: the dialog says so and offers to try again. */
export const Failed: Story = {
  args: {
    signOut: fn(async () => {
      throw new Error("Couldn't reach the server. Try again in a moment.");
    }),
  },
  play: async ({ canvasElement }) => {
    await confirmSignOut(canvasElement);
    await expect(
      await within(canvasElement.ownerDocument.body).findByRole('alert')
    ).toHaveTextContent("Couldn't reach the server. Try again in a moment.");
  },
};
