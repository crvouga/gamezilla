import { useClock } from '@pkgs/clock-client-ts/solid';
import { GameDisclosure } from '@pkgs/game-board-ui-client-ts/game-disclosure';
import { GameActionButton } from '@pkgs/game-ui-client-ts/game-action-button';
import { GameBoardStage } from '@pkgs/game-ui-client-ts/game-board-stage';
import { GameChoiceGrid } from '@pkgs/game-ui-client-ts/game-choice-grid';
import { GameClock } from '@pkgs/game-ui-client-ts/game-clock';
import { GameCountdown } from '@pkgs/game-ui-client-ts/game-countdown';
import {
  GamePlayerChip,
  GamePlayerRail,
} from '@pkgs/game-ui-client-ts/game-player-rail';
import { GameLayout } from '@pkgs/game-ui-client-ts/game-screen';
import { GameSearchStage } from '@pkgs/game-ui-client-ts/game-search-stage';
import { GameActions, GameSection } from '@pkgs/game-ui-client-ts/game-section';
import { GameStat } from '@pkgs/game-ui-client-ts/game-stat';
import { GameTurnPill } from '@pkgs/game-ui-client-ts/game-turn-pill';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { ExampleRoot } from '@pkgs/ui-root-client-ts/fixtures/example-root';
import { ScreenIntro } from '@pkgs/ui-root-client-ts/screen-intro';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { createSignal, Show } from 'solid-js';
import { DiscDropBoardExample } from '../../storybook/fixtures/disc-drop-board-example';

const PACES = [
  { value: 'short', title: '2 min', detail: 'Quick round' },
  { value: 'medium', title: '5 min', detail: 'Find your rhythm' },
  { value: 'long', title: '10 min', detail: 'Take your time' },
];

function ArenaOpponent(): JSX.Element {
  return (
    <GamePlayerChip
      name="Atlas"
      tags={<Badge intent="neutral" label="Rival" />}
      trailing={<GameClock label="Atlas" value="5:00" />}
    />
  );
}

function ArenaPlayers(): JSX.Element {
  return (
    <GamePlayerRail aria-label="Players">
      <ArenaOwnPlayer />
      <ArenaOpponent />
    </GamePlayerRail>
  );
}

function PaceChooser(props: {
  pace: string;
  onPace: (pace: string) => void;
  onFind: () => void;
  onStart: () => void;
}): JSX.Element {
  return (
    <GameSection
      title="Choose your pace"
      description="Fast and focused or time to explore."
    >
      <GameChoiceGrid
        label="Round length"
        choices={PACES}
        value={props.pace}
        onChange={props.onPace}
      />
      <GameActions>
        <GameActionButton
          title="Find a rival"
          variant="solid"
          operation={() => {
            props.onFind();
            return Promise.resolve();
          }}
        />
        <GameActionButton
          title="Start round"
          operation={() => {
            props.onStart();
            return Promise.resolve();
          }}
        />
      </GameActions>
      <GameDisclosure title="Round options">
        <p>Extra choices stay here, without opening a dialog.</p>
      </GameDisclosure>
    </GameSection>
  );
}

function SearchingState(props: { onStop: () => void }): JSX.Element {
  return (
    <StackVertical gap="md">
      <GameSearchStage
        motif="discs"
        title="Finding a rival"
        description="Looking for a round at your chosen pace."
        elapsed="0 seconds"
      />
      <GameActions>
        <Button
          title="Stop searching"
          variant="outline"
          onClick={props.onStop}
        />
      </GameActions>
    </StackVertical>
  );
}

function ArenaOwnPlayer(): JSX.Element {
  return (
    <GamePlayerChip
      name="Nova"
      active
      nameTag={<Badge intent="neutral" label="You" />}
      tags={<Badge intent="success" label="Ready" />}
      trailing={<GameClock label="Nova" value="5:00" active />}
    />
  );
}

type GameArenaExampleProps = {
  boardInteractive?: boolean;
  searching?: boolean;
  onSearchingChange?: (searching: boolean) => void;
};

export default function GameArenaExample(
  props: GameArenaExampleProps = {}
): JSX.Element {
  const clock = useClock();
  const [pace, setPace] = createSignal('medium');
  const [localSearching, setLocalSearching] = createSignal(false);
  const searching = (): boolean => props.searching ?? localSearching();
  const setSearching = (value: boolean): void => {
    setLocalSearching(value);
    props.onSearchingChange?.(value);
  };
  const [deadline, setDeadline] = createSignal<number | null>(null);
  return (
    <ExampleRoot>
      <ScreenIntro title="Orbit Rally" subtitle="Play a round together." />
      <GameLayout
        aside={
          <GameSection title="Your progress">
            <GameStat label="Rating" value="1,240" detail="12 rounds played" />
          </GameSection>
        }
      >
        <GameBoardStage
          players={<ArenaPlayers />}
          information={
            <GameTurnPill
              emphasis="yours"
              title="Your turn."
              trailing={
                <GameCountdown
                  label="Make your first move"
                  deadline={deadline()}
                />
              }
            />
          }
        >
          <DiscDropBoardExample interactive={props.boardInteractive ?? true} />
        </GameBoardStage>
        <Show
          when={searching()}
          fallback={
            <PaceChooser
              pace={pace()}
              onPace={setPace}
              onFind={() => setSearching(true)}
              onStart={() => setDeadline(clock.now() + 30_000)}
            />
          }
        >
          <SearchingState onStop={() => setSearching(false)} />
        </Show>
      </GameLayout>
    </ExampleRoot>
  );
}
