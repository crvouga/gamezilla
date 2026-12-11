import { GameChoiceGrid } from '@pkgs/game-ui-client-ts/game-choice-grid';
import {
  GameLobbyDock,
  GameLobbyScreen,
  GameModeCard,
  GameOpponentCard,
} from '@pkgs/game-ui-client-ts/game-lobby';
import { GameMotifContext } from '@pkgs/game-ui-client-ts/game-motif';
import { Avatar } from '@pkgs/ui-root-client-ts/avatar';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { ExampleRoot } from '@pkgs/ui-root-client-ts/fixtures/example-root';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import type { JSX } from '@solidjs/web';
import { createSignal, For, Show } from 'solid-js';

export type GameLobbyExampleProps = {
  players: number;
  ready: boolean;
  summary: boolean;
  opponent?: boolean;
  onReady: () => void;
  onLeave: () => void;
};

const NAMES = ['River', 'Atlas', 'Juniper', 'Sol', 'Wren', 'Indigo', 'Marlow'];

const LINES: Readonly<Record<string, string>> = {
  easy: "I'm still learning the game. Take your time.",
  medium: "I play a steady game. Let's see how you do.",
  hard: "I don't give much away. Bring your best game.",
};

function OpponentExample(): JSX.Element {
  const [strength, setStrength] = createSignal('medium');
  return (
    <GameOpponentCard
      avatar={<Avatar kind="bot" size="lg" />}
      name={`Bot (${strength()})`}
      caption="Plays second"
      line={LINES[strength()]}
    >
      <GameChoiceGrid
        label="Strength"
        choices={[
          { value: 'easy', title: 'Easy', detail: 'Forgiving' },
          { value: 'medium', title: 'Medium', detail: 'Balanced' },
          { value: 'hard', title: 'Hard', detail: 'Relentless' },
        ]}
        value={strength()}
        onChange={setStrength}
      />
    </GameOpponentCard>
  );
}

export default function GameLobbyExample(
  props: GameLobbyExampleProps
): JSX.Element {
  return (
    <ExampleRoot bounded>
      <GameLobbyScreen
        screenId="example-lobby"
        dock={
          <GameLobbyDock
            status={
              props.ready ? 'Waiting for the host.' : 'Ready when you are.'
            }
          >
            <Button
              title={props.ready ? "I'm not ready" : "I'm ready"}
              variant={props.ready ? 'outline' : 'solid'}
              size="lg"
              fullWidth
              onClick={() => props.onReady()}
            />
            <Button
              title="Leave"
              variant="ghost"
              intent="neutral"
              fullWidth
              onClick={() => props.onLeave()}
            />
          </GameLobbyDock>
        }
      >
        <GameMotifContext value={() => 'discs'}>
          <GameModeCard
            eyebrow="Game session"
            title="Connect Four"
            summary={
              <Show when={props.summary}>
                Line up four discs in a row before your opponent does.
              </Show>
            }
            facts={[
              { id: 'players', label: 'Players', value: props.players },
              { id: 'clock', label: 'Clock', value: '5 min' },
              { id: 'rating', label: 'Rating', value: 'Unrated' },
            ]}
          />
        </GameMotifContext>
        <Show when={props.opponent === true}>
          <OpponentExample />
        </Show>
        <MenuSection title="Players">
          <For each={NAMES.slice(0, props.players)}>
            {(name) => <MenuRow title={name} />}
          </For>
        </MenuSection>
      </GameLobbyScreen>
    </ExampleRoot>
  );
}
