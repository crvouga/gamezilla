import { LiveSpacePill } from '@pkgs/ui-root-client-ts/app-bar';
import { AppFrame } from '@pkgs/ui-root-client-ts/app-frame';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { STORY_SIGNED_IN_IDENTITY } from './account-face-story.example';
import { AppBarView } from './app-bar-view';
import { AppHeaderGlobalMenuView } from './app-header-global-menu-view';
import { STORY_APP_TABS, STORY_LONG_APP_TABS } from './app-tabs-story.example';
import type { ConnectionCause } from './connection-cause';
import { ConnectionStatusIndicator } from './connection-notice';
import type { OfflineNetworkController } from './offline-network-controller';
import { OfflinePreferenceProvider } from './offline-preference';
import { WorkOfflineStatus } from './work-offline-status';

function accountMenu() {
  return (
    <AppHeaderGlobalMenuView
      identity={STORY_SIGNED_IN_IDENTITY}
      connectivity="online"
      onNavigate={fn()}
    />
  );
}

function offlineController(offline: boolean): OfflineNetworkController {
  return {
    isOffline: () => offline,
    setOffline: fn(),
    subscribe: () => () => undefined,
    ready: () => Promise.resolve(),
    persisted: () => Promise.resolve(),
  };
}

function statusAndAccount(cause: ConnectionCause, workingOffline: boolean) {
  return (
    <OfflinePreferenceProvider controller={offlineController(workingOffline)}>
      <StackHorizontal align="center" gap="sm">
        <WorkOfflineStatus />
        <ConnectionStatusIndicator cause={cause} />
        {accountMenu()}
      </StackHorizontal>
    </OfflinePreferenceProvider>
  );
}

const meta = {
  id: 'screens-shell-app-bar',
  title: 'Screens/Shell/App bar',
  component: AppBarView,
  tags: ['autodocs', 'viewport-desktop'],
  globals: { viewport: { value: 'desktop', isRotated: false } },
  parameters: {
    appRouter: true,
    appFrame: false,
    controls: { exclude: ['tabs', 'trailing', 'live'] },
  },
  args: { tabs: STORY_APP_TABS, pathname: '/', onSelect: fn() },
  decorators: [(Story) => <AppFrame header={<Story />}>{null}</AppFrame>],
  render: (args) => <AppBarView {...args} trailing={accountMenu()} />,
} satisfies Meta<typeof AppBarView>;
export default meta;
type Story = StoryObj<typeof meta>;

/**
 * State A, no space open: the floating bar with the product's mark, Spaces
 * current on a raised violet tile, and the account in its well.
 */
export const SpacesCurrent: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('banner')).toBeVisible();
    const nav = canvas.getByRole('navigation', { name: 'Navigation' });
    const current = within(nav).getByRole('button', { name: 'Spaces' });
    await expect(current).toHaveAttribute('aria-current', 'page');
  },
};

/** On Search: its tile is the current page. */
export const SearchCurrent: Story = { args: { pathname: '/search' } };

/** On the inbox: the Notifications tile is the current page. */
export const NotificationsCurrent: Story = {
  args: { pathname: '/notifications' },
};

/** A nested route keeps its tab's tile current. */
export const ProfileCurrent: Story = { args: { pathname: '/profile/friends' } };

/** A page outside every tab (a missing page): none is current. */
export const NoneCurrent: Story = { args: { pathname: '/no-such-page' } };

/** Long labels: in a narrow window labels give way and the art stays. */
export const LongLabels: Story = { args: { tabs: STORY_LONG_APP_TABS } };

/** Pressing a destination hands its tab to the shell to navigate. */
export const SelectProfile: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const profile = await canvas.findByRole('button', { name: 'Profile' });
    await userEvent.click(profile);
    await expect(args.onSelect).toHaveBeenCalledWith(STORY_APP_TABS[3]);
  },
};

/** Tab walks the bar in reading order: destinations, then the account. */
export const KeyboardNavigation: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: 'Spaces' })).toHaveFocus();
    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: 'Search' })).toHaveFocus();
  },
};

/**
 * State C, a space minimized: the app bar returns with the space's live
 * return control inside it, before the account, so the bar keeps its height
 * and nothing below it moves.
 */
export const LiveSpace: Story = {
  render: (args) => (
    <AppBarView
      {...args}
      trailing={accountMenu()}
      live={
        <LiveSpacePill
          title="Chess"
          detail="your turn"
          label="Return to Chess, your turn"
          onOpen={fn()}
        />
      }
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      within(canvas.getByRole('banner')).getByRole('button', {
        name: 'Return to Chess, your turn',
      })
    ).toBeVisible();
  },
};

/** A space that lost touch: the light turns amber and the words say so. */
export const LiveSpaceReconnecting: Story = {
  render: (args) => (
    <AppBarView
      {...args}
      trailing={accountMenu()}
      live={
        <LiveSpacePill
          title="Battleship"
          detail="reconnecting"
          status="reconnecting"
          label="Return to Battleship, reconnecting"
          onOpen={fn()}
        />
      }
    />
  ),
};

/** Work offline is on: a badge says so and the connection mark shows why. */
export const WorkingOffline: Story = {
  render: (args) => (
    <AppBarView {...args} trailing={statusAndAccount('workingOffline', true)} />
  ),
};

/** The device has no internet: the connection mark appears beside the account. */
export const DeviceOffline: Story = {
  render: (args) => (
    <AppBarView {...args} trailing={statusAndAccount('deviceOffline', false)} />
  ),
};

/** Online, but the server can't be reached: the server mark, not the Wi-Fi one. */
export const ServerUnreachable: Story = {
  render: (args) => (
    <AppBarView {...args} trailing={statusAndAccount('unreachable', false)} />
  ),
};
