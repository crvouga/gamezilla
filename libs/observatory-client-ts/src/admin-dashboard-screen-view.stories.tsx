import { KeyRoundIcon } from '@pkgs/ui-root-client-ts/icons';
import { fn } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { AdminDashboardScreenView } from './admin-dashboard-screen-view';

const meta = {
  id: 'screens-admin-dashboard',
  title: 'Screens/Admin/Dashboard',
  component: AdminDashboardScreenView,
  tags: ['autodocs'],
  parameters: { appRouter: true, controls: { exclude: ['denial'] } },
  args: {
    onObservatory: fn().mockName('onObservatory'),
    onPopulation: fn().mockName('onPopulation'),
    onPuzzles: fn().mockName('onPuzzles'),
    onSignOut: fn().mockName('onSignOut'),
  },
} satisfies Meta<typeof AdminDashboardScreenView>;
export default meta;
type Story = StoryObj<typeof meta>;

/**
 * An administrator's dashboard: the User Observatory, the Synthetic
 * Population and the puzzle catalogues, with Sign out in the header.
 */
export const Dashboard: Story = {};

/** A signed-in person who is not an administrator: the denial replaces it. */
export const Denied: Story = {
  args: {
    denial: {
      icon: KeyRoundIcon,
      title: 'Not available',
      dataSet: { testid: 'administration-denied', reason: 'not_granted' },
    },
  },
};
