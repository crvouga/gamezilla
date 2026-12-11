import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { fn } from 'storybook/test';
import {
  createJSXDecorator,
  type Meta,
  type StoryObj,
} from 'storybook-solidjs-vite';
import {
  EMPTY_ACTIVITY,
  OFFLINE_ACTIVITY,
  POPULATED_ACTIVITY,
} from './profile-match-activity.example';
import { ProfileMatchActivityView } from './profile-match-activity-view';

/** On the profile's own inset, as the page draws it. */
const onProfile = createJSXDecorator((Story) => (
  <StackVertical padding="lg">
    <Story />
  </StackVertical>
));

const meta = {
  id: 'profile-match-activity',
  title: 'Screens/Profile/Match activity',
  component: ProfileMatchActivityView,
  args: { state: POPULATED_ACTIVITY, onRetry: fn() },
  tags: ['autodocs', 'viewport-responsive'],
  decorators: [onProfile],
} satisfies Meta<typeof ProfileMatchActivityView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const RecentMatches: Story = {};
export const Empty: Story = { args: { state: EMPTY_ACTIVITY } };
export const Offline: Story = { args: { state: OFFLINE_ACTIVITY } };
export const Downloading: Story = {
  args: { state: { kind: 'not_downloaded', sync: 'downloading' } },
};
export const NotOnThisDevice: Story = {
  args: { state: { kind: 'not_downloaded', sync: 'offline' } },
};
export const Failed: Story = {
  args: { state: { kind: 'not_downloaded', sync: 'failed' } },
};
export const Denied: Story = { args: { state: { kind: 'denied' } } };

/** Refreshing failed: the results saved earlier, and that they could not be refreshed. */
export const RefreshFailed: Story = {
  args: {
    state:
      POPULATED_ACTIVITY.kind === 'ready'
        ? {
            ...POPULATED_ACTIVITY,
            notice: { kind: 'failed', validatedAt: '2026-11-30T07:30:00Z' },
          }
        : POPULATED_ACTIVITY,
  },
};
