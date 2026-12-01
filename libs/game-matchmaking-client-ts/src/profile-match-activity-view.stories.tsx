import { fn } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import {
  EMPTY_ACTIVITY,
  OFFLINE_ACTIVITY,
  POPULATED_ACTIVITY,
} from './profile-match-activity.example';
import { ProfileMatchActivityView } from './profile-match-activity-view';

const meta = {
  id: 'profile-match-activity',
  title: 'Screens/Profile/Match activity',
  component: ProfileMatchActivityView,
  args: { state: POPULATED_ACTIVITY, onRetry: fn() },
  tags: ['autodocs', 'viewport-responsive'],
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
