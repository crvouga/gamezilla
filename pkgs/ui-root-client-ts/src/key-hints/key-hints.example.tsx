import type { JSX } from '@solidjs/web';
import { ExampleRoot } from '../../storybook/fixtures/example-root';
import { KeyHints } from './index';

export default function KeyHintsExample(): JSX.Element {
  return (
    <ExampleRoot>
      <KeyHints
        lead="Drag a number to its match."
        hints={[
          { keys: ['Enter'], label: 'start or end' },
          { keys: ['Arrows'], label: 'draw' },
          { keys: ['Esc'], label: 'cancel' },
          { keys: ['Del'], label: 'remove' },
        ]}
      />
    </ExampleRoot>
  );
}
