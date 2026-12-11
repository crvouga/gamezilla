import { Handles } from '@libs/test-ids-shared-ts/handles';
import { DismissibleBannerPortalProvider } from '@pkgs/ui-root-client-ts/dismissible-top-banner';
import { expect, fn, userEvent, within } from 'storybook/test';
import {
  createJSXDecorator,
  type Meta,
  type StoryObj,
} from 'storybook-solidjs-vite';
import { SignedOutNoticeBannerView } from './signed-out-notice-banner-view';

const withBannerHost = createJSXDecorator((Story) => (
  <DismissibleBannerPortalProvider>
    <Story />
  </DismissibleBannerPortalProvider>
));

const meta = {
  id: 'screens-shell-signed-out-notice',
  title: 'Screens/Shell/Signed out notice',
  component: SignedOutNoticeBannerView,
  tags: ['autodocs'],
  decorators: [withBannerHost],
  parameters: { appRouter: true },
  args: { visible: true, unshared: 0, onDismiss: fn(), onSignIn: fn() },
} satisfies Meta<typeof SignedOutNoticeBannerView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Signed out from another device (or the sign-in ran out); nothing was lost. */
export const SignedOut: Story = {};

/** Signed out with changes that had not been shared: they were not kept. */
export const ChangesNotKept: Story = { args: { unshared: 3 } };

/** "Sign in" opens sign-in from the banner. */
export const SignInAgain: Story = {
  play: async ({ args, canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await body.findByTestId(Handles.signedOutNoticeSignIn)
    );
    await expect(args.onSignIn).toHaveBeenCalledOnce();
  },
};
