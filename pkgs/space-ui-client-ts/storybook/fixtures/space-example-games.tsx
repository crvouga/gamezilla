import type { SpaceGame } from '../../src/space-types';
import { spaceExampleBattleship } from './space-example-battleship';
import { spaceExampleChessSetup } from './space-example-chess';
import { heartsSpaceExample } from './space-example-hearts';
import { spaceExampleLightCycles } from './space-example-light-cycles';
import { spaceExampleWordTiles } from './space-example-word-tiles';
import type { SpaceStoryViewpoint } from './space-story-viewpoint';

export type SpaceExampleGameKey =
  | 'lightCycles'
  | 'chess'
  | 'hearts'
  | 'battleship'
  | 'wordTiles';

export type SpaceExamplePlayKey = Exclude<SpaceExampleGameKey, 'chess'>;

export const SPACE_EXAMPLE_GAME_KEYS: readonly SpaceExampleGameKey[] = [
  'lightCycles',
  'chess',
  'hearts',
  'battleship',
  'wordTiles',
];

export const SPACE_EXAMPLE_PLAY_KEYS: readonly SpaceExamplePlayKey[] = [
  'lightCycles',
  'hearts',
  'battleship',
  'wordTiles',
];

export function spaceExampleBots(key: SpaceExampleGameKey): number {
  return key === 'hearts' ? 2 : 0;
}

export function spaceExampleGame(
  key: SpaceExampleGameKey,
  role: SpaceStoryViewpoint,
  onAction: (id: string) => void
): SpaceGame {
  if (key === 'chess') return spaceExampleChessSetup();
  if (key === 'hearts') return heartsSpaceExample({ viewer: role, onAction });
  if (key === 'battleship') return spaceExampleBattleship({ role, onAction });
  if (key === 'wordTiles') return spaceExampleWordTiles({ role, onAction });
  return spaceExampleLightCycles({ role, onAction });
}
