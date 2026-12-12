import { expect, within } from 'storybook/test';
import type {
  SpaceExampleGameKey,
  SpaceExamplePlayKey,
} from './space-example-games';
import type { SpaceStoryViewpoint } from './space-story-viewpoint';

export const SPACE_STORY_GAMES = [
  'light-cycles',
  'chess',
  'hearts',
  'battleship',
  'word-tiles',
] as const;

export type SpaceStoryGame = (typeof SPACE_STORY_GAMES)[number];

export type SpaceStoryPlayGame = Exclude<SpaceStoryGame, 'chess'>;

export const SPACE_STORY_ROLES: readonly SpaceStoryViewpoint[] = [
  'host',
  'guest',
];

export type SpaceMatrix = {
  readonly games: readonly SpaceStoryGame[];
  readonly roles: readonly SpaceStoryViewpoint[];
};

export function spaceStoryGame(
  globals: Readonly<Record<string, unknown>>
): SpaceStoryGame {
  const value = globals['spaceGame'];
  return SPACE_STORY_GAMES.find((game) => game === value) ?? 'light-cycles';
}

export function spaceStoryRole(
  globals: Readonly<Record<string, unknown>>
): SpaceStoryViewpoint {
  return globals['spaceRole'] === 'host' ? 'host' : 'guest';
}

export const SPACE_STORY_FIXTURE: Readonly<
  Record<SpaceStoryGame, SpaceExampleGameKey>
> = {
  'light-cycles': 'lightCycles',
  chess: 'chess',
  hearts: 'hearts',
  battleship: 'battleship',
  'word-tiles': 'wordTiles',
};

export const SPACE_STORY_PLAY_FIXTURE: Readonly<
  Record<SpaceStoryPlayGame, SpaceExamplePlayKey>
> = {
  'light-cycles': 'lightCycles',
  hearts: 'hearts',
  battleship: 'battleship',
  'word-tiles': 'wordTiles',
};

export async function expectSpaceBarActions(
  canvasElement: HTMLElement,
  role: SpaceStoryViewpoint
): Promise<void> {
  const bar = within(within(canvasElement).getByRole('banner'));
  const destructive = role === 'host' ? 'Stop space' : 'Leave space';
  const names = [
    'People in this space',
    ...(role === 'host' ? ['Space settings'] : []),
    'Minimize space',
    destructive,
  ];
  for (const name of names)
    await expect(bar.getByRole('button', { name })).toBeVisible();
  const buttons = bar.getAllByRole('button');
  await expect(buttons.at(-1)).toBe(
    bar.getByRole('button', { name: destructive })
  );
  await expect(buttons.at(-2)).toBe(
    bar.getByRole('button', { name: 'Minimize space' })
  );
}
