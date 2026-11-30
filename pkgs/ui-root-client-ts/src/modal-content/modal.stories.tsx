import { ModalButton, ModalFooter } from '@pkgs/ui-root-client-ts/modal-parts';
import { ResponsiveSurface } from '@pkgs/ui-root-client-ts/responsive-surface';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { SuccessState } from '@pkgs/ui-root-client-ts/success-state';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { ModalContent } from './index';
import Example from './modal.example';

const meta = {
  id: 'components-overlay-modal',
  title: 'Organisms/ModalContent',
  component: ModalContent,
  tags: ['autodocs'],
} satisfies Meta;
export default meta;

export const States: StoryObj = {
  parameters: { controls: { disable: true } },
  render: () => <Example />,
};

/** The sign-in outcome must fit without scrolling when the viewport has room. */
export const SignedIn: StoryObj = {
  tags: ['viewport-responsive'],
  render: () => (
    <div class="box h-dvh">
      <ResponsiveSurface visible title="Sign in" onClose={() => undefined}>
        <StackVertical justify="center" minHeight="state">
          <SuccessState
            title="Signed in"
            body="You're signed in on this device."
          />
        </StackVertical>
        <ModalFooter>
          <ModalButton label="Done" onClick={() => undefined} />
        </ModalFooter>
      </ResponsiveSurface>
    </div>
  ),
};

/** Long content still scrolls beneath the pinned title. */
export const LongContent: StoryObj = {
  tags: ['viewport-responsive'],
  render: () => (
    <div class="box h-dvh">
      <ResponsiveSurface visible title="Long content" onClose={() => undefined}>
        <StackVertical gap="lg">
          {Array.from({ length: 30 }, (_, index) => (
            <SuccessState variant="compact" title={`Item ${index + 1}`} />
          ))}
        </StackVertical>
        <ModalFooter>
          <ModalButton label="Done" onClick={() => undefined} />
        </ModalFooter>
      </ResponsiveSurface>
    </div>
  ),
};
