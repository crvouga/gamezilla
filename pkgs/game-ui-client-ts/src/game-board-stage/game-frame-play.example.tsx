import { GameActionBar } from '@pkgs/game-ui-client-ts/game-action-bar';
import { GameBoardStage } from '@pkgs/game-ui-client-ts/game-board-stage';
import type { GamePlayerState } from '@pkgs/game-ui-client-ts/game-player-parts';
import {
  GAME_PLAYER_CHIP_AVATAR_SIZE,
  GamePlayerChip,
  GamePlayerRail,
} from '@pkgs/game-ui-client-ts/game-player-rail';
import { GameTurnPill } from '@pkgs/game-ui-client-ts/game-turn-pill';
import {
  GameWatcherCount,
  GameWatchingFooter,
} from '@pkgs/game-ui-client-ts/game-watching';
import { Avatar } from '@pkgs/ui-root-client-ts/avatar';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { ExampleRoot } from '@pkgs/ui-root-client-ts/fixtures/example-root';
import { ExampleSection } from '@pkgs/ui-root-client-ts/fixtures/example-section';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { createSignal, For } from 'solid-js';
import {
  type ExampleSeat,
  exampleAvatar,
  exampleSeats,
} from '../../storybook/fixtures/game-frame-example-data';

import { ScreenExampleBoard } from '../../storybook/fixtures/screen-example-game';

const OUT: GamePlayerState = { kind: 'out', label: 'Out' };
const RECONNECTING: GamePlayerState = {
  kind: 'reconnecting',
  label: 'Reconnecting',
};

function stateOf(index: number): GamePlayerState | null {
  if (index === 2) return OUT;
  if (index === 3) return RECONNECTING;
  return null;
}

function Rail(props: { seats: readonly ExampleSeat[] }): JSX.Element {
  return (
    <div class="box w-full" style={{ container: 'game-column / inline-size' }}>
      <GamePlayerRail aria-label="Players">
        <GamePlayerChip
          name="You"
          avatar={<Avatar you size={GAME_PLAYER_CHIP_AVATAR_SIZE} />}
          swatch={{ color: 'player1', mark: '●' }}
          stat={{ label: 'Score', value: '18' }}
        />
        <For each={props.seats}>
          {(seat, index) => (
            <GamePlayerChip
              name={seat.name}
              avatar={exampleAvatar(seat, GAME_PLAYER_CHIP_AVATAR_SIZE)}
              swatch={seat.look}
              stat={{ label: 'Score', value: seat.score }}
              state={stateOf(index())}
              tags={index() === 0 ? <Badge label="Passed" /> : undefined}
              active={index() === 1}
              onPress={() => undefined}
            />
          )}
        </For>
      </GamePlayerRail>
    </div>
  );
}

function Layouts(): JSX.Element {
  return (
    <>
      <ExampleSection title="Two players">
        <GameBoardStage
          information={<GameTurnPill emphasis="yours" title="Your turn." />}
          players={<Rail seats={exampleSeats(1)} />}
        >
          <ScreenExampleBoard />
        </GameBoardStage>
      </ExampleSection>
      <ExampleSection title="Four players: active, Out">
        <Rail seats={exampleSeats(3)} />
      </ExampleSection>
      <ExampleSection title="Eight players: active, Out, Reconnecting, long names">
        <GameBoardStage
          information={<GameTurnPill title="Stockfish to move." />}
          players={<Rail seats={exampleSeats(7)} />}
        >
          <ScreenExampleBoard />
        </GameBoardStage>
      </ExampleSection>
      <ExampleSection title="Solo: the board and the turn only">
        <GameBoardStage information={<GameTurnPill title="12 moves left." />}>
          <ScreenExampleBoard />
        </GameBoardStage>
      </ExampleSection>
    </>
  );
}

function Pills(): JSX.Element {
  return (
    <ExampleSection title="Turn pill: yours, neutral, outcome tones">
      <StackVertical gap="sm">
        <GameTurnPill
          emphasis="yours"
          title="Your turn."
          detail="Place a wall or move."
        />
        <GameTurnPill title="Erin to move." />
        <GameTurnPill tone="success" title="Ready to start." />
        <GameTurnPill
          tone="warning"
          title="Your clock is low."
          emphasis="yours"
        />
      </StackVertical>
    </ExampleSection>
  );
}

function Actions(): JSX.Element {
  const [tool, setTool] = createSignal('move');
  const toolItem = (id: string, label: string) => ({
    id,
    label,
    testId: `example-mode-${id}`,
    onPress: () => setTool(id),
    pressed: tool() === id,
  });
  return (
    <ExampleSection title="Action bar: tools with one pressed, a primary step">
      <GameActionBar
        aria-label="Actions"
        items={[
          toolItem('move', 'Move'),
          toolItem('h', 'Horizontal wall'),
          toolItem('v', 'Vertical wall'),
          {
            id: 'pass',
            label: 'Pass',
            testId: 'example-pass',
            onPress: () => undefined,
            emphasis: 'primary',
          },
        ]}
      >
        <Button title="Resign" intent="neutral" variant="outline" />
      </GameActionBar>
    </ExampleSection>
  );
}

function Watching(): JSX.Element {
  return (
    <ExampleSection title="Watching: the footer and the watcher count">
      <StackHorizontal gap="sm" align="center">
        <GameWatcherCount value={12_400} label="12,400 watching" />
      </StackHorizontal>
      <GameWatchingFooter
        title="You're watching"
        detail="Moves appear as they are played."
        action={<Button title="Sit here" size="sm" />}
      />
    </ExampleSection>
  );
}

export default function GameFramePlayExample(): JSX.Element {
  return (
    <ExampleRoot>
      <Layouts />
      <Pills />
      <Actions />
      <Watching />
    </ExampleRoot>
  );
}
