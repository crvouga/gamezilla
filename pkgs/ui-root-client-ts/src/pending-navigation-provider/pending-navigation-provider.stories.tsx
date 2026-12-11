import { onCleanup } from 'solid-js';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { Button } from '../button/index';
import { usePendingNavigation } from '../pending-navigation';
import {
  PendingNavigationConfirmation,
  PendingNavigationProvider,
} from './index';

function TriggerConfirm() {
  const nav = usePendingNavigation();
  if (nav !== undefined) {
    const release = nav.register({
      pending: () => true,
      cancel: () => undefined,
    });
    onCleanup(release);
  }
  return (
    <Button
      title="Leave page"
      onClick={() => nav?.request(() => undefined)}
      dataSet={{ testid: 'trigger-pending-navigation' }}
    />
  );
}

const meta = {
  id: 'organisms-pending-navigation-confirmation',
  title: 'Organisms/Pending navigation confirmation',
  component: PendingNavigationConfirmation,
  tags: ['autodocs'],
  render: () => (
    <PendingNavigationProvider>
      <TriggerConfirm />
      <PendingNavigationConfirmation />
    </PendingNavigationProvider>
  ),
} satisfies Meta<typeof PendingNavigationConfirmation>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Idle confirmation gate ready to prompt when navigation is blocked. */
export const Ready: Story = { parameters: { knownShift: true } };
