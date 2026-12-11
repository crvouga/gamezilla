import { GameScreen } from '@pkgs/game-ui-client-ts/game-screen';
import { GameSearchStage } from '@pkgs/game-ui-client-ts/game-search-stage';
import { GameSection } from '@pkgs/game-ui-client-ts/game-section';
import { GameSessionLayout } from '@pkgs/game-ui-client-ts/game-session-layout';
import { GameTurnPill } from '@pkgs/game-ui-client-ts/game-turn-pill';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { ScreenExampleFrame } from '@pkgs/ui-root-client-ts/fixtures/screen-example-frame';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { createSignal, Match, Show, Switch } from 'solid-js';
import {
  ScreenExampleSetup,
  ScreenExampleStage,
} from '../../storybook/fixtures/screen-example-game';

function SetupPhases(props: {
  phase: string;
  setPhase: (phase: string) => void;
}): JSX.Element {
  return (
    <Switch>
      <Match when={props.phase === 'setup'}>
        <ScreenExampleSetup
          label="Find an opponent"
          onStart={() => props.setPhase('searching')}
        />
      </Match>
      <Match when={props.phase === 'searching'}>
        <StackVertical gap="md">
          <GameSearchStage
            motif="discs"
            title="Finding an opponent"
            description="Looking for someone at your pace."
            elapsed="0 seconds"
          />
          <StackHorizontal gap="sm">
            <Button
              title="Stop searching"
              variant="outline"
              onClick={() => props.setPhase('setup')}
            />
            <Button
              title="Preview a match"
              onClick={() => props.setPhase('playing')}
            />
          </StackHorizontal>
        </StackVertical>
      </Match>
    </Switch>
  );
}

export default function MatchmakingScreenExample(): JSX.Element {
  const [phase, setPhase] = createSignal('setup');
  return (
    <ScreenExampleFrame>
      <GameScreen screenId="example-matchmaking" title="Matchmaking">
        <GameSessionLayout
          setup={<SetupPhases phase={phase()} setPhase={setPhase} />}
          aside={
            phase() === 'playing' || phase() === 'completed' ? (
              <GameSection title="Your rating">
                <p class="text textBody">1,240</p>
              </GameSection>
            ) : undefined
          }
          status={
            <Show when={phase() === 'playing' || phase() === 'completed'}>
              <GameTurnPill
                live
                title={phase() === 'playing' ? 'Your turn' : 'Round complete'}
              />
            </Show>
          }
          actions={
            <Show when={phase() === 'playing' || phase() === 'completed'}>
              <Button
                title={
                  phase() === 'playing'
                    ? 'Finish match'
                    : 'Find another opponent'
                }
                onClick={() =>
                  setPhase(phase() === 'playing' ? 'completed' : 'setup')
                }
              />
            </Show>
          }
        >
          <Show when={phase() === 'playing' || phase() === 'completed'}>
            <ScreenExampleStage />
          </Show>
        </GameSessionLayout>
      </GameScreen>
    </ScreenExampleFrame>
  );
}
