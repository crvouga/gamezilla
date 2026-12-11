import { BOOT_GLOBAL_MENU_IDENTITY } from '@libs/app-env-client-ts/global-menu-identity-context';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { expect, fn, userEvent, within } from 'storybook/test';
import {
  createJSXDecorator,
  type Meta,
  type StoryObj,
} from 'storybook-solidjs-vite';
import { STORY_SIGNED_IN_IDENTITY } from './account-face-story.example';
import { AppHeaderGlobalMenuView } from './app-header-global-menu-view';

const withHeaderEnd = createJSXDecorator((Story) => (
  <StackVertical minHeight="screen" align="end" paddingX="md" paddingTop="sm">
    <Story />
  </StackVertical>
));

const meta = {
  id: 'screens-shell-account-menu',
  title: 'Screens/Shell/Account menu',
  component: AppHeaderGlobalMenuView,
  tags: ['autodocs'],
  decorators: [withHeaderEnd],
  parameters: {
    appRouter: true,
    appFrame: false,
    controls: { exclude: ['identity'] },
  },
  args: {
    identity: STORY_SIGNED_IN_IDENTITY,
    connectivity: 'online',
    onNavigate: fn(),
  },
} satisfies Meta<typeof AppHeaderGlobalMenuView>;
export default meta;
type Story = StoryObj<typeof meta>;

async function openMenu(canvasElement: HTMLElement, status: string) {
  const canvas = within(canvasElement.ownerDocument.body);
  const trigger = await canvas.findByRole('button', { name: 'Account menu' });
  await userEvent.click(trigger);
  const connectivity = await canvas.findByRole('menuitem', {
    name: `Connection status ${status}`,
  });
  await expect(connectivity).toBeVisible();
}

/** Closed: only the person's face shows in the header. */
export const Closed: Story = {};

/** Open for a named account: the header names them, rows show live status. */
export const Open: Story = {
  play: ({ canvasElement }) => openMenu(canvasElement, 'Online'),
};

/** Before anyone is published (boot), the header falls back to "Account". */
export const OpenWithoutIdentity: Story = {
  args: {
    identity: BOOT_GLOBAL_MENU_IDENTITY,
    connectivity: 'warning',
  },
  play: ({ canvasElement }) => openMenu(canvasElement, 'Sync issue'),
};

export const MuteSound: Story = {
  play: async ({ args, canvasElement }) => {
    await openMenu(canvasElement, 'Online');
    const menu = within(canvasElement.ownerDocument.body);
    const mute = await menu.findByRole('menuitem', {
      name: 'Mute sound effects',
    });
    await userEvent.click(mute);
    await expect(args.onNavigate).not.toHaveBeenCalled();
    await openMenu(canvasElement, 'Online');
    const unmute = await menu.findByRole('menuitem', {
      name: 'Unmute sound effects',
    });
    await expect(unmute).toBeVisible();
  },
};

/** A guest on this device: the header names their username, with no address. */
export const OpenGuest: Story = {
  args: {
    identity: {
      ...STORY_SIGNED_IN_IDENTITY,
      usernameLabel: '@QuietOtter482',
      email: null,
    },
  },
  play: ({ canvasElement }) => openMenu(canvasElement, 'Online'),
};

/** The device is offline: the connection row says so before it is opened. */
export const OpenOffline: Story = {
  args: { connectivity: 'offline' },
  play: ({ canvasElement }) => openMenu(canvasElement, 'Offline'),
};

/** A long username and address truncate inside the menu's header. */
export const OpenLongIdentity: Story = {
  args: {
    identity: {
      ...STORY_SIGNED_IN_IDENTITY,
      usernameLabel: '@Grandmaster_of_midnight_blitz_7',
      email:
        'a.really.long.email.address.that.keeps.going@subdomain.example.com',
    },
  },
  play: ({ canvasElement }) => openMenu(canvasElement, 'Online'),
};
