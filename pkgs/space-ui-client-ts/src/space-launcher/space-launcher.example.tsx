import {
  SpaceLauncher,
  type SpaceLauncherAction,
  type SpaceLauncherGame,
} from '@pkgs/space-ui-client-ts/space-launcher';
import { SpaceStageTemplate } from '@pkgs/space-ui-client-ts/space-stage-template';
import type { JSX } from '@solidjs/web';
import {
  SpaceExampleFrame,
  type SpaceExampleSpies,
  spaceExampleChrome,
} from '../../storybook/fixtures/space-example-frame';
import {
  SPACE_EXAMPLE_HOST_NAME,
  spaceExamplePeople,
} from '../../storybook/fixtures/space-example-people';
import type {
  SpaceStorySeat,
  SpaceStoryViewpoint,
} from '../../storybook/fixtures/space-story-viewpoint';

export const SPACE_EXAMPLE_LAUNCHER_GAMES: readonly SpaceLauncherGame[] = [
  {
    key: 'chess',
    name: 'Chess',
    motif: 'checkered',
    players: { counts: [2], bots: true },
  },
  {
    key: 'connect-four',
    name: 'Connect Four',
    motif: 'discs',
    players: { counts: [2], bots: true },
  },
  {
    key: 'battleship',
    name: 'Battleship',
    motif: 'fleet',
    players: { counts: [2], bots: true },
  },
  {
    key: 'pong',
    name: 'Pong',
    motif: 'court',
    players: { counts: [2], bots: true },
  },
  {
    key: 'quoridor',
    name: 'Quoridor',
    motif: 'walls',
    players: { counts: [2, 4], bots: true },
  },
  {
    key: 'word-tiles',
    name: 'Word Tiles',
    motif: 'letters',
    players: { counts: [2, 3, 4], bots: false },
  },
  {
    key: 'light-cycles',
    name: 'Light Cycles',
    motif: 'trails',
    players: { counts: [2, 3, 4], bots: false },
  },
  {
    key: 'hearts',
    name: 'Hearts',
    motif: 'cards',
    players: { counts: [4], bots: true },
  },
  {
    key: 'numberlink',
    name: 'Numberlink',
    motif: 'paths',
    players: { counts: [1], bots: false },
  },
  {
    key: 'sokoban',
    name: 'Sokoban',
    motif: 'crates',
    players: { counts: [1], bots: false },
  },
];

function withSuggestion(
  role: SpaceStorySeat
): readonly SpaceLauncherGame[] {
  if (role === 'guest') return SPACE_EXAMPLE_LAUNCHER_GAMES;
  return SPACE_EXAMPLE_LAUNCHER_GAMES.map((game) =>
    game.key === 'pong'
      ? { ...game, suggestedBy: { name: 'ana', you: false } }
      : game
  );
}

export const SPACE_EXAMPLE_QUICK_ACTIONS: readonly SpaceLauncherAction[] = [
  {
    key: 'chess:puzzle',
    gameKey: 'chess',
    screen: 'puzzle',
    title: 'Play Chess puzzles',
    caption: 'Rated puzzles',
    motif: 'checkered',
  },
  {
    key: 'chess:matchmaking',
    gameKey: 'chess',
    screen: 'matchmaking',
    title: 'Chess matchmaking',
    caption: 'Find an opponent',
    motif: 'checkered',
  },
  {
    key: 'light-cycles:matchmaking',
    gameKey: 'light-cycles',
    screen: 'matchmaking',
    title: 'Light Cycles matchmaking',
    caption: 'Find an opponent',
    motif: 'trails',
  },
];

export const SPACE_EXAMPLE_RECENT_ACTIONS: readonly SpaceLauncherAction[] = [
  {
    key: 'numberlink:puzzle-library',
    gameKey: 'numberlink',
    screen: 'puzzle-library',
    title: 'Play Numberlink puzzles',
    caption: 'Puzzle packs',
    motif: 'paths',
  },
];

export type SpaceLauncherExampleProps = SpaceExampleSpies & {
  viewpoint: SpaceStoryViewpoint;
  onChoose: (key: string) => void;
  onAction?: ((action: SpaceLauncherAction) => void) | undefined;
  onSuggest?: ((key: string) => void) | undefined;
};

export default function SpaceLauncherExample(
  props: SpaceLauncherExampleProps
): JSX.Element {
  const people = () =>
    spaceExamplePeople({ role: props.viewpoint.seat, phase: 'choosing' });
  return (
    <SpaceExampleFrame viewpoint={props.viewpoint}>
      <SpaceStageTemplate {...spaceExampleChrome(props)}>
        <SpaceLauncher
          can={props.viewpoint.can}
          hostName={SPACE_EXAMPLE_HOST_NAME}
          present={people().length}
          games={withSuggestion(props.viewpoint.seat)}
          quickActions={SPACE_EXAMPLE_QUICK_ACTIONS}
          recentActions={SPACE_EXAMPLE_RECENT_ACTIONS}
          lookingAt={undefined}
          onChoose={(key) => props.onChoose(key)}
          onAction={props.onAction}
          onSuggest={props.onSuggest}
        />
      </SpaceStageTemplate>
    </SpaceExampleFrame>
  );
}
