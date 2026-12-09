import { SuccessState } from '@pkgs/ui-root-client-ts/success-state';
import type { JSX } from '@solidjs/web';
import { ExampleRoot } from '../../storybook/fixtures/example-root';

export default function SuccessStateExample(): JSX.Element {
  return (
    <ExampleRoot>
      <label class="text textLabel text-text-secondary">
        {'Dialog outcome'}
      </label>

      <div class="box h-70">
        <SuccessState
          title="Profile updated"
          body="Your changes will be visible to teammates after the next sync."
          action={{ label: 'Done', onClick: () => undefined }}
        />
      </div>

      <div class="divider" role="separator" />

      <label class="text textLabel text-text-secondary">{'Title only'}</label>

      <div class="box h-60">
        <SuccessState title="All caught up" />
      </div>
    </ExampleRoot>
  );
}
