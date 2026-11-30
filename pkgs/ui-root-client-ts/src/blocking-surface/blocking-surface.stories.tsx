import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { ErrorState } from '../error-state/index';
import { LoadingState } from '../loading-state/index';
import { BlockingSurface } from './index';

const meta = {
  id: 'components-feedback-blockingsurface',
  title: 'Molecules/BlockingSurface',
  component: BlockingSurface,
  args: {
    visible: true,
    label: 'Opening checkout',
    onRequestClose: () => undefined,
  },
} satisfies Meta<typeof BlockingSurface>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Loading: Story = {
  tags: ['viewport-responsive'],
  args: { children: <LoadingState caption="Opening payment provider…" /> },
};
export const Failed: Story = {
  tags: ['viewport-responsive'],
  args: {
    children: (
      <ErrorState
        title="Couldn't open checkout"
        body="Check your connection and try again."
        retry={{ onClick: () => undefined }}
      />
    ),
  },
};
