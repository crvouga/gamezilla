import { GameMoveSteps } from '@pkgs/game-ui-client-ts/game-move-steps';
import { ExampleRoot } from '@pkgs/ui-root-client-ts/fixtures/example-root';
import { ExampleSection } from '@pkgs/ui-root-client-ts/fixtures/example-section';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { createSignal } from 'solid-js';

const LABELS = {
  first: 'Go to the start',
  back: 'Previous move',
  forward: 'Next move',
  last: 'Go to the final position',
};
const TEST_IDS = {
  first: 'step-first',
  back: 'step-back',
  forward: 'step-forward',
  last: 'step-last',
};

export default function GameMoveStepsExample(): JSX.Element {
  const [shown, setShown] = createSignal(3);
  return (
    <ExampleRoot>
      <ExampleSection title="partway through a seven-move game">
        <P variant="caption">{`Move ${shown()} of 7`}</P>
        <GameMoveSteps
          aria-label="Moves"
          testId="steps"
          shown={shown()}
          last={7}
          onSeek={setShown}
          labels={LABELS}
          testIds={TEST_IDS}
        />
      </ExampleSection>
      <ExampleSection title="at the start">
        <GameMoveSteps
          aria-label="Moves"
          testId="steps"
          shown={0}
          last={7}
          onSeek={() => undefined}
          labels={LABELS}
          testIds={TEST_IDS}
        />
      </ExampleSection>
      <ExampleSection title="at the end">
        <GameMoveSteps
          aria-label="Moves"
          testId="steps"
          shown={7}
          last={7}
          onSeek={() => undefined}
          labels={LABELS}
          testIds={TEST_IDS}
        />
      </ExampleSection>
    </ExampleRoot>
  );
}
