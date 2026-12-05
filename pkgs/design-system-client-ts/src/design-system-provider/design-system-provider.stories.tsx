import { P } from '@pkgs/ui-root-client-ts/text';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { DesignSystemProvider } from './index';

const meta = {
  id: 'foundations-design-system-provider',
  title: 'Foundations/DesignSystemProvider',
  component: DesignSystemProvider,
  tags: ['autodocs'],
} satisfies Meta<typeof DesignSystemProvider>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Encapsulates theme tokens, sound preferences, UI cues, motion and haptics. */
export const Default: Story = {
  render: () => (
    <DesignSystemProvider fixedLayout={{ width: 640, height: 360 }}>
      <P>Theme tokens, motion policy, and sensory cues active.</P>
    </DesignSystemProvider>
  ),
};
