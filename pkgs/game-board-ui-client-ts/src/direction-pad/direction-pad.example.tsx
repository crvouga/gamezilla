import {
  DirectionPad,
  type DirectionPadProps,
} from '@pkgs/game-board-ui-client-ts/direction-pad';
import { ExampleRoot } from '@pkgs/ui-root-client-ts/fixtures/example-root';
import { ExampleSection } from '@pkgs/ui-root-client-ts/fixtures/example-section';
import type { JSX } from '@solidjs/web';
import { fn } from 'storybook/test';

export const DIRECTION_LABELS = {
  up: 'Steer up',
  right: 'Steer right',
  down: 'Steer down',
  left: 'Steer left',
};

export default function DirectionPadExample(): JSX.Element {
  const onDirection =
    fn<DirectionPadProps['onDirection']>().mockName('onDirection');
  return (
    <ExampleRoot>
      <ExampleSection title="Enabled: steers on touch, before the finger lifts">
        <DirectionPad
          labels={DIRECTION_LABELS}
          disabled={false}
          testId="direction-pad-example"
          onDirection={onDirection}
        />
      </ExampleSection>
      <ExampleSection title="Medium: a step at a time, beside other controls">
        <DirectionPad
          labels={DIRECTION_LABELS}
          disabled={false}
          size="md"
          testId="direction-pad-example-md"
          onDirection={onDirection}
        />
      </ExampleSection>
      <ExampleSection title="Disabled: between rounds or while watching">
        <DirectionPad
          labels={DIRECTION_LABELS}
          disabled={true}
          testId="direction-pad-example-disabled"
          onDirection={onDirection}
        />
      </ExampleSection>
      <ExampleSection title="Concealed: its room kept, for a rider that cannot steer now">
        <DirectionPad
          labels={DIRECTION_LABELS}
          disabled={true}
          concealed
          testId="direction-pad-example-concealed"
          onDirection={onDirection}
        />
      </ExampleSection>
    </ExampleRoot>
  );
}
