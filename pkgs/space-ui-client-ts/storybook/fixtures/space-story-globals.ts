import { expect, within } from 'storybook/test';
import type {
  SpaceExampleGameKey,
  SpaceExamplePlayKey,
} from './space-example-games';
import {
  SPACE_STORY_VIEWPOINTS,
  type SpaceStoryViewpoint,
  type SpaceStoryViewpointId,
} from './space-story-viewpoint';

export const SPACE_STORY_GAMES = [
  'light-cycles',
  'chess',
  'hearts',
  'battleship',
  'word-tiles',
] as const;

export type SpaceStoryGame = (typeof SPACE_STORY_GAMES)[number];

export type SpaceStoryPlayGame = Exclude<SpaceStoryGame, 'chess'>;

export type SpaceMatrix = {
  readonly games: readonly SpaceStoryGame[];
  readonly viewpoints: readonly SpaceStoryViewpointId[];
};

export const SPACE_STORY_VIEWPOINT_MATRIX: SpaceMatrix = {
  games: SPACE_STORY_GAMES.slice(0, 1),
  viewpoints: SPACE_STORY_VIEWPOINTS,
};

export function spaceStoryGame(
  globals: Readonly<Record<string, unknown>>
): SpaceStoryGame {
  const value = globals['spaceGame'];
  return SPACE_STORY_GAMES.find((game) => game === value) ?? 'light-cycles';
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

export function spaceStoryBarActions(
  viewpoint: SpaceStoryViewpoint
): readonly string[] {
  const host = viewpoint.seat === 'host';
  const leaves = !host && (!viewpoint.following || viewpoint.paused);
  const stops = host && !viewpoint.following;
  return [
    'People in this space',
    ...(stops ? ['Space settings'] : []),
    'Minimize space',
    ...(stops ? ['Stop space'] : []),
    ...(leaves ? ['Leave space'] : []),
  ];
}

export async function expectSpaceBarActions(
  canvasElement: HTMLElement,
  viewpoint: SpaceStoryViewpoint
): Promise<void> {
  const bar = within(within(canvasElement).getByRole('banner'));
  const names = spaceStoryBarActions(viewpoint);
  for (const name of names)
    await expect(bar.getByRole('button', { name })).toBeVisible();
  const buttons = bar.getAllByRole('button');
  const ending = names.slice(names.indexOf('Minimize space'));
  for (const [offset, name] of ending.entries())
    await expect(buttons.at(offset - ending.length)).toBe(
      bar.getByRole('button', { name })
    );
}
