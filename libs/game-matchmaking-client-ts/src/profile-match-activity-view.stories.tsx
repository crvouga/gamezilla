import { fn } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import {
  EMPTY_ACTIVITY,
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
export const Loading: Story = { args: { state: { kind: 'loading' } } };
export const Failed: Story = { args: { state: { kind: 'failed' } } };
