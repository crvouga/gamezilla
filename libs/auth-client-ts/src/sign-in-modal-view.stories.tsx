import { NO_SIGN_IN_METHODS_REASON } from '@libs/auth-shared-ts/auth-errors';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { AuthFlowError } from '@pkgs/auth-root-client-ts/auth-flow-error';
import { AuthLinkRequiredError } from '@pkgs/auth-root-client-ts/auth-link-required-error';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { SignInCapabilitiesProvider } from './sign-in-capabilities-context';
import { SignInModalView } from './sign-in-modal-view';

const LINK_REQUIRED = new AuthLinkRequiredError({
  token: 'link-7f3a9c2e',
  email: 'avery@example.com',
  providers: ['google'],
  provider: 'apple',
});

const meta = {
  id: 'screens-account-sign-in',
  title: 'Screens/Account/Sign in',
  component: SignInModalView,
  tags: ['autodocs'],
  parameters: {
    appRouter: true,
    controls: { exclude: ['error', 'providers'] },
  },
  args: {
    visible: true,
    phase: 'idle',
    error: null,
    methodsLoading: false,
    providers: ['google', 'apple'],
    signInUnavailableReason: null,
    onClose: fn(),
    onDismiss: fn(),
    onSignIn: fn(),
    onRetry: fn(),
    onProveLink: fn(),
    onSeparate: fn(),
    onContinueWithEmail: fn(),
  },
} satisfies Meta<typeof SignInModalView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Choose a sign-in method: every method the server enables, in order. */
export const ChooseMethod: Story = {};

/** Only Google is enabled on the server, so it is the one choice. */
export const GoogleOnly: Story = { args: { providers: ['google'] } };

/** Only Apple is enabled on the server. */
export const AppleOnly: Story = { args: { providers: ['apple'] } };

/** This device also supports signing in with an emailed link. */
export const WithEmail: Story = {
  render: (args) => (
    <SignInCapabilitiesProvider
      value={{ google: true, apple: true, email: true, ready: true }}
    >
      <SignInModalView {...args} />
    </SignInCapabilitiesProvider>
  ),
};

/** Email remains available when no external provider is enabled. */
export const EmailOnly: Story = {
  ...WithEmail,
  args: { providers: [] },
};

/** The synced sign-in method flags have not arrived yet. */
export const MethodsLoading: Story = {
  args: { methodsLoading: true, providers: [] },
};

/** The server enables no sign-in method: the dialog says why. */
export const NoMethods: Story = {
  args: { providers: [], signInUnavailableReason: NO_SIGN_IN_METHODS_REASON },
};

/** A method was chosen: the dialog waits while the provider signs in. */
export const SigningIn: Story = { args: { phase: 'loading' } };

/** The provider sign-in was cancelled or didn't finish; it can be retried. */
export const Failed: Story = {
  args: { phase: 'error', error: new AuthFlowError('cancelled') },
};

/** A sign-in started before a redirect never came back in time. */
export const TimedOut: Story = {
  args: {
    phase: 'error',
    error: new Error('Sign-in timed out. Please try again.'),
  },
};

/**
 * Signing in with Apple matched an address another account already uses:
 * prove that account to connect Apple to it, or keep a separate account.
 */
export const ConnectAccounts: Story = {
  args: { phase: 'error', error: LINK_REQUIRED },
};

/** Pressing a provider hands it to the sign-in lifecycle. */
export const PressGoogle: Story = {
  play: async ({ args, canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByTestId(Handles.authMethodGoogle));
    await expect(args.onSignIn).toHaveBeenCalledWith('google');
  },
};
