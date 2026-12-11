import { Handles } from '@libs/test-ids-shared-ts/handles';
import type { AuthClientPort } from '@pkgs/auth-root-shared-ts/auth-client-port';
import { outlastLoadingDelay } from '@pkgs/ui-root-client-ts/story-time';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { AuthClientProvider } from './auth-client-provider';
import { EmailSignInSurface } from './email-sign-in-surface';

function emailPort(
  requestEmailLink: AuthClientPort['requestEmailLink']
): AuthClientPort {
  const unused = async (): Promise<never> => {
    throw new Error('Unexpected authentication operation in email story');
  };
  return {
    provider: 'storybook',
    session: {
      getSnapshot: () => ({ session: null, isHydrated: true, error: null }),
      subscribe: () => () => undefined,
      refresh: async () => undefined,
    },
    requestEmailLink,
    signInWithEmailLink: fn(async () => undefined),
    signIn: unused,
    signOut: unused,
    signOutEverywhere: unused,
    listIdentities: unused,
    prepareLink: unused,
    linkProvider: unused,
    unlinkProvider: unused,
    createSeparateAccount: unused,
    getFreshToken: unused,
  };
}

const meta = {
  id: 'screens-account-email-sign-in',
  title: 'Screens/Account/Email sign in',
  component: EmailSignInSurface,
  tags: ['autodocs'],
  parameters: { appRouter: true },
  args: {
    visible: true,
    onClose: fn(),
    start: fn(async (runner: () => Promise<void>) => runner()),
    pendingLink: null,
  },
  render: (args, context) => {
    const state = context.parameters['emailRequest'];
    const port = emailPort(
      state === 'pending'
        ? () => new Promise<void>(() => undefined)
        : state === 'failed'
          ? async () => {
              throw new Error('Unable to send your sign-in link. Try again.');
            }
          : async () => undefined
    );
    return (
      <AuthClientProvider port={port}>
        <EmailSignInSurface {...args} />
      </AuthClientProvider>
    );
  },
} satisfies Meta<typeof EmailSignInSurface>;
export default meta;
type Story = StoryObj<typeof meta>;

async function requestLink(canvasElement: HTMLElement): Promise<void> {
  const body = within(canvasElement.ownerDocument.body);
  await userEvent.type(
    await body.findByRole('textbox', { name: 'Email address' }),
    'avery@example.com'
  );
  await userEvent.click(await body.findByTestId(Handles.authEmailRequestLink));
}

/** Enter an address before a link can be requested. */
export const Address: Story = {};

/** An incomplete address keeps the request disabled. */
export const InvalidAddress: Story = {
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.type(
      await body.findByRole('textbox', { name: 'Email address' }),
      'avery'
    );
    await expect(body.getByTestId(Handles.authEmailRequestLink)).toBeDisabled();
  },
};

/** The request is waiting for the service. */
export const Sending: Story = {
  parameters: { emailRequest: 'pending' },
  play: async ({ canvasElement }) => {
    await requestLink(canvasElement);
    outlastLoadingDelay(canvasElement);
    await expect(
      await within(canvasElement.ownerDocument.body).findByRole('button', {
        name: 'Sending…',
      })
    ).toBeVisible();
  },
};

/** The request failed; the address remains available for retry. */
export const SendFailed: Story = {
  parameters: { emailRequest: 'failed' },
  play: async ({ canvasElement }) => {
    await requestLink(canvasElement);
    await expect(
      await within(canvasElement.ownerDocument.body).findByText(
        'Unable to send your sign-in link. Try again.'
      )
    ).toBeVisible();
  },
};

/** After requesting a link, paste it from the email. */
export const CheckEmail: Story = {
  play: async ({ canvasElement }) => {
    await requestLink(canvasElement);
    await expect(
      await within(canvasElement.ownerDocument.body).findByRole('textbox', {
        name: 'Sign-in link',
      })
    ).toBeVisible();
  },
};

/** A pasted link enables Sign in. */
export const LinkEntered: Story = {
  play: async ({ canvasElement }) => {
    await requestLink(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.type(
      await body.findByRole('textbox', { name: 'Sign-in link' }),
      'https://example.com/auth/verify?token=storybook'
    );
    await expect(body.getByTestId(Handles.authEmailSignIn)).toBeEnabled();
  },
};

/** Changing address returns to the first step. */
export const ChangeAddress: Story = {
  play: async ({ canvasElement }) => {
    await requestLink(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await body.findByTestId(Handles.authEmailChangeAddress)
    );
    await expect(
      await body.findByRole('textbox', { name: 'Email address' })
    ).toHaveValue('avery@example.com');
  },
};
