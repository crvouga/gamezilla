import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { ErrorState } from '../error-state/index';
import { LoadingState } from '../loading-state/index';
import { BlockingSurface } from './index';

type SurfaceArgs = { label: string };

const meta = {
  id: 'components-feedback-blockingsurface',
  title: 'Molecules/BlockingSurface',
  component: BlockingSurface,
  args: { label: 'Opening checkout' },
} satisfies Meta<SurfaceArgs>;
export default meta;
type Story = StoryObj<SurfaceArgs>;
/**
 * A handoff that settles by itself is `busy`: it only waits, and its owner
 * closes it when the handoff succeeds or times out (see `BillingDeparture`).
 */
export const Loading: Story = {
  tags: ['viewport-responsive'],
  render: (args) => (
    <BlockingSurface
      visible
      busy
      label={args.label}
      onRequestClose={() => undefined}
    >
      <LoadingState caption="Opening payment provider…" />
    </BlockingSurface>
  ),
};
export const Failed: Story = {
  tags: ['viewport-responsive'],
  render: (args) => (
    <BlockingSurface
      visible
      label={args.label}
      onRequestClose={() => undefined}
    >
      <ErrorState
        title="Couldn't open checkout"
        body="Check your connection and try again."
        retry={{ onClick: () => undefined }}
      />
    </BlockingSurface>
  ),
};
