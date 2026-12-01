import { GameTurnPill } from '@pkgs/game-ui-client-ts/game-turn-pill';
import { ExampleRoot } from '@pkgs/ui-root-client-ts/fixtures/example-root';
import type { JSX } from '@solidjs/web';
import { createSignal, Show } from 'solid-js';
import { ScreenExampleSetup } from '../../storybook/fixtures/screen-example-game';

export default function GameSetupPanelExample(): JSX.Element {
  const [ready, setReady] = createSignal(false);
  return (
    <ExampleRoot>
      <ScreenExampleSetup onStart={() => setReady(true)} />
      <Show when={ready()}>
        <GameTurnPill live title="Ready to play" tone="success" />
      </Show>
    </ExampleRoot>
  );
}
