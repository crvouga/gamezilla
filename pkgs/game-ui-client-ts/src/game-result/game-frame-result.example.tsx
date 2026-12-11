import {
  GameResultHeadline,
  type GameStandingRow,
  GameStandings,
  GameStatTiles,
} from '@pkgs/game-ui-client-ts/game-result';
import { GameResultPlayers } from '@pkgs/game-ui-client-ts/game-result/game-result-players';
import { ExampleRoot } from '@pkgs/ui-root-client-ts/fixtures/example-root';
import { ExampleSection } from '@pkgs/ui-root-client-ts/fixtures/example-section';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import {
  exampleAvatar,
  exampleSeat,
  exampleSeats,
} from '../../storybook/fixtures/game-frame-example-data';

const STANDING_AVATAR = 'sm';

function standings(count: number): readonly GameStandingRow[] {
  return exampleSeats(count).map((seat, index) => ({
    id: seat.id,
    place: index + 1,
    name: index === 1 ? 'You' : seat.name,
    avatar: exampleAvatar(seat, STANDING_AVATAR),
    score: seat.score,
    readiness:
      index % 2 === 0
        ? { label: 'Ready', ready: true }
        : { label: 'Not ready', ready: false },
    you: index === 1,
  }));
}

function facing(index: number, score: string, winner: boolean) {
  const seat = exampleSeat(index);
  return {
    id: seat.id,
    name: seat.name,
    avatar: exampleAvatar(seat, 'lg'),
    score,
    winner,
  };
}

function FaceToFace(): JSX.Element {
  return (
    <>
      <ExampleSection title="Face to face: a win">
        <GameResultPlayers
          aria-label="Players"
          players={[facing(0, '1', true), facing(1, '0', false)]}
        />
      </ExampleSection>
      <ExampleSection title="Face to face: a draw, and a long name">
        <GameResultPlayers
          aria-label="Players"
          players={[facing(0, '½', false), facing(4, '½', false)]}
        />
      </ExampleSection>
    </>
  );
}

function TwoPlayers(): JSX.Element {
  return (
    <ExampleSection title="Two players: headline and standings">
      <StackVertical gap="lg">
        <GameResultHeadline
          title="You came 2nd"
          caption="Erin wins by 5 points."
        />
        <GameStandings
          aria-label="Standings"
          scoreLabel="Points"
          rows={standings(2)}
        />
      </StackVertical>
    </ExampleSection>
  );
}

function EightPlayers(): JSX.Element {
  return (
    <ExampleSection title="Eight players with readiness for a rematch">
      <StackVertical gap="lg">
        <GameResultHeadline
          title="Erin wins"
          caption="Host starts the rematch"
        />
        <GameStandings
          aria-label="Standings"
          scoreLabel="Points"
          rows={standings(8)}
        />
      </StackVertical>
    </ExampleSection>
  );
}

function Solo(): JSX.Element {
  return (
    <ExampleSection title="Solo: stat tiles">
      <StackVertical gap="lg">
        <GameResultHeadline title="Solved" />
        <GameStatTiles
          aria-label="Your run"
          tiles={[
            { id: 'moves', label: 'Moves', value: '42' },
            { id: 'pushes', label: 'Pushes', value: '17' },
            { id: 'time', label: 'Time', value: '3:08', detail: 'Best 2:51' },
          ]}
        />
      </StackVertical>
    </ExampleSection>
  );
}

export default function GameFrameResultExample(): JSX.Element {
  return (
    <ExampleRoot>
      <FaceToFace />
      <TwoPlayers />
      <EightPlayers />
      <Solo />
    </ExampleRoot>
  );
}
