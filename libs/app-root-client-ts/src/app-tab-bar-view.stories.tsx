import { LiveSpacePill } from '@pkgs/ui-root-client-ts/app-bar';
import { AppFrame } from '@pkgs/ui-root-client-ts/app-frame';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { AppTabBarView } from './app-tab-bar-view';
import { STORY_APP_TABS, STORY_LONG_APP_TABS } from './app-tabs-story.example';

const meta = {
  id: 'screens-shell-tab-bar',
  title: 'Screens/Shell/Tab bar',
  component: AppTabBarView,
  tags: ['autodocs'],
  parameters: {
    appRouter: true,
    appFrame: false,
    controls: { exclude: ['tabs'] },
  },
  args: { tabs: STORY_APP_TABS, pathname: '/', onSelect: fn() },
  decorators: [
    (Story) => (
      <AppFrame>
        <StackVertical grow>
          <StackVertical grow>{null}</StackVertical>
          <Story />
        </StackVertical>
      </AppFrame>
    ),
  ],
} satisfies Meta<typeof AppTabBarView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** At home: Spaces is the current page. */
export const SpacesCurrent: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const navigation = canvas.getByRole('navigation', { name: 'Navigation' });
    for (const name of ['Spaces', 'Search', 'Notifications', 'Profile']) {
      const tab = canvas.getByRole('button', { name });
      const art = tab.querySelector('img');
      if (art === null) throw new Error(`Missing illustration for ${name}`);
      await art.decode();
      await expect(art.naturalWidth).toBeGreaterThan(0);
      await expect(art).toHaveAttribute('alt', '');
      await expect(art).toHaveAttribute('aria-hidden', 'true');
      await expect(art.getBoundingClientRect().width).toBe(32);
      await expect(tab).toHaveTextContent(name);
    }
    await expect(navigation.scrollWidth).toBeLessThanOrEqual(
      navigation.clientWidth
    );
  },
};

/** On Search: its tab is the current page. */
export const SearchCurrent: Story = { args: { pathname: '/search' } };

/** On the inbox: Notifications is the current page. */
export const NotificationsCurrent: Story = {
  args: { pathname: '/notifications' },
};

/** A nested route keeps its tab current (a profile sub-screen → Profile). */
export const ProfileCurrent: Story = { args: { pathname: '/profile/friends' } };

/** A route outside every tab (an open space) marks no tab current. */
export const NoTabCurrent: Story = { args: { pathname: '/space/abc' } };

/** Long localized labels truncate within their tab. */
export const LongLabels: Story = { args: { tabs: STORY_LONG_APP_TABS } };

/** A single composed sub contributes a single tab. */
export const SingleTab: Story = { args: { tabs: STORY_APP_TABS.slice(0, 1) } };

/** Pressing a tab hands its spec to the shell to navigate. */
export const SelectSearch: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const search = await canvas.findByRole('button', { name: 'Search' });
    await userEvent.click(search);
    await expect(args.onSelect).toHaveBeenCalledWith(STORY_APP_TABS[1]);
  },
};

/**
 * The running space floats above the phone navigation without taking room in
 * the layout, so the bar and the page above it stay where they were.
 */
export const LiveSpace: Story = {
  render: (args) => (
    <StackVertical>
      <AppTabBarView
        {...args}
        dock={
          <LiveSpacePill
            title="Chess"
            detail="your turn"
            label="Return to Chess, your turn"
            placement="dock"
            onOpen={fn()}
          />
        }
      />
    </StackVertical>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const pill = await canvas.findByRole('button', {
      name: 'Return to Chess, your turn',
    });
    await expect(getComputedStyle(pill).position).toBe('absolute');
  },
};
